"""Freeze the StrandKit correction network for CPU inference with LiteRT.

A short, explicit graph avoids an additional TensorFlow/ONNX toolchain. Before
publishing, check operator layout and batch norm fusion against torch on random
data. Only a checkpoint produced locally by training.matte should be used.
"""

import argparse
import hashlib
import json
from pathlib import Path

import flatbuffers
import numpy as np
import torch
from ai_edge_litert import schema_py_generated as s
from ai_edge_litert.interpreter import Interpreter
from torch.nn.utils import fuse_conv_bn_eval

from training.matte import ROOT, SIZE, Matte, batch


class Model:
    def __init__(self):
        self.graph = g = s.SubGraphT()
        g.name = "main"
        g.tensors = []
        g.operators = []
        self.model = m = s.ModelT()
        m.version = 3
        m.operatorCodes = []
        m.description = "StrandKit | Hair matte correction | FLOAT32"
        m.subgraphs = [g]
        m.buffers = [s.BufferT()]
        self.codes = {}

    def tensor(self, name, shape, data=None):
        t = s.TensorT()
        t.name = name
        t.shape = list(shape)
        t.type = s.TensorType.FLOAT32
        t.hasRank = True
        if data is not None:
            arr = np.ascontiguousarray(data)
            if arr.dtype == np.int32:
                t.type = s.TensorType.INT32
            else:
                assert arr.dtype == np.float32
            assert list(arr.shape) == t.shape
            buf = s.BufferT()
            buf.data = arr.view("uint8").flatten()
            t.buffer = len(self.model.buffers)
            self.model.buffers.append(buf)
        self.graph.tensors.append(t)
        return len(self.graph.tensors) - 1

    def shape(self, t):
        return self.graph.tensors[t].shape

    def operation(self, code, inputs, result, options=None):
        if code not in self.codes:
            op = s.OperatorCodeT()
            op.builtinCode = code
            op.deprecatedBuiltinCode = code
            self.codes[code] = len(self.model.operatorCodes)
            self.model.operatorCodes.append(op)
        item = s.OperatorT()
        item.opcodeIndex = self.codes[code]
        item.inputs = inputs
        item.outputs = [result]
        if options is not None:
            item.builtinOptions = options
            item.builtinOptionsType = getattr(s.BuiltinOptions, type(options).__name__[:-1])
        self.graph.operators.append(item)
        return result

    def conv(self, inp, name, layer, *, relu=True):
        conv = fuse_conv_bn_eval(layer[0], layer[1]) if relu else layer
        weights = conv.weight.detach().numpy().transpose(0, 2, 3, 1)
        bias = conv.bias.detach().numpy()
        filt = self.tensor(name + "/weight", weights.shape, weights)
        offset = self.tensor(name + "/bias", bias.shape, bias)
        opt = s.Conv2DOptionsT()
        opt.padding = s.Padding.SAME
        opt.strideH = opt.strideW = 1
        if relu:
            opt.fusedActivationFunction = s.ActivationFunctionType.RELU
        out = self.tensor(name, [*self.shape(inp)[:3], len(bias)])
        return self.operation(s.BuiltinOperator.CONV_2D, [inp, filt, offset], out, opt)

    def pool(self, inp, name):
        opt = s.Pool2DOptionsT()
        opt.padding = s.Padding.VALID
        opt.strideH = opt.strideW = opt.filterHeight = opt.filterWidth = 2
        _, h, w, c = self.shape(inp)
        out = self.tensor(name, [1, h // 2, w // 2, c])
        return self.operation(s.BuiltinOperator.AVERAGE_POOL_2D, [inp], out, opt)

    def join(self, name, skip, low):
        _, h, w, c = self.shape(skip)
        n = self.shape(low)[3]
        size = self.tensor(name + "/size", [2], np.int32([h, w]))
        up = self.tensor(name + "/up", [1, h, w, n])
        self.operation(
            s.BuiltinOperator.RESIZE_NEAREST_NEIGHBOR, [low, size], up, s.ResizeNearestNeighborOptionsT()
        )
        opt = s.ConcatenationOptionsT()
        opt.axis = 3
        out = self.tensor(name, [1, h, w, c + n])
        return self.operation(s.BuiltinOperator.CONCATENATION, [skip, up], out, opt)

    def serialize(self, model, shape=(1, SIZE, SIZE, 8), logistic=True):
        image = self.tensor("features", shape)
        self.graph.inputs = [image]
        one = self.conv(image, "one", model.one)
        two = self.conv(self.pool(one, "pool1"), "two", model.two)
        low = self.conv(self.pool(two, "pool2"), "low", model.encoder)
        if hasattr(model, "deep"):
            deep = self.conv(self.pool(low, "pool3"), "deep", model.deep)
            center = self.conv(deep, "center", model.center)
            low = self.join("skip3", low, center)
        mid = self.conv(low, "bridge", model.bridge)
        join = self.conv(self.join("skip2", two, mid), "join", model.join)
        top = self.conv(self.join("skip1", one, join), "decode", model.decode)
        raw = self.conv(top, "head", model.head, relu=False)
        if logistic:
            prob = self.tensor("probability", self.shape(raw))
            self.operation(s.BuiltinOperator.LOGISTIC, [raw], prob)
            self.graph.outputs = [prob]
        else:
            self.graph.outputs = [raw]
        builder = flatbuffers.Builder(1024)
        builder.Finish(self.model.Pack(builder), file_identifier=b"TFL3")
        return bytes(builder.Output())


def export(source, dest):
    torch.set_num_threads(1)
    torch.backends.mkldnn.enabled = False
    model = Matte().eval()
    model.load_state_dict(torch.load(source / "best.pt", map_location="cpu", weights_only=True))
    frozen = Model().serialize(model)
    net = Interpreter(model_content=frozen, num_threads=1)
    net.allocate_tensors()
    rng = np.random.default_rng(73)
    worst = 0
    for _ in range(10):
        probe = rng.uniform(-1, 1, (1, SIZE, SIZE, 8)).astype("float32")
        ref = model(batch(probe)).sigmoid().detach().numpy()
        net.set_tensor(net.get_input_details()[0]["index"], probe)
        net.invoke()
        pred = net.get_tensor(net.get_output_details()[0]["index"])[..., 0]
        worst = max(worst, float(abs(ref - pred).max()))
        np.testing.assert_allclose(ref, pred, rtol=1e-4, atol=1e-5)
    dest.write_bytes(frozen)
    return {"sha256": hashlib.sha256(frozen).hexdigest(), "bytes": len(frozen), "max_abs_err": worst}


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("folder", type=Path, nargs="?", default=ROOT / "runs/training")
    args = p.parse_args()
    path = args.folder / "correction.tflite"
    report = export(args.folder, path)
    (args.folder / "export.json").write_text(json.dumps(report, indent=2) + "\n")
    print(report)
