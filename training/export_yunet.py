"""Export the local MIT-licensed YuNet detector to a fixed-size LiteRT graph.

Input is one 512x512 BGR image in the 0..255 range. The only output is a
table of class*object probability and four box offsets, in stride order.
Unused keypoint heads are removed. This handles the pinned model only.
"""

import argparse
import hashlib
import json
from pathlib import Path

import cv2
import flatbuffers
import numpy as np
import onnx
from ai_edge_litert import schema_py_generated as s
from ai_edge_litert.interpreter import Interpreter

from training.export_matte import Model

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "assets/yunet.onnx"
SOURCE_SHA = "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4"
STRIDES = (8, 16, 32)
OP = s.BuiltinOperator


def build():
    if hashlib.sha256(SOURCE.read_bytes()).hexdigest() != SOURCE_SHA:
        raise ValueError("Unexpected YuNet source.")
    g = onnx.load(SOURCE).graph
    m = Model()
    m.model.description = "OpenCV Zoo YuNet (Shiqi Yu, MIT) | box scores only"
    values = {t.name: onnx.numpy_helper.to_array(t) for t in g.initializer}
    tensors = {"input": m.tensor("bgr", [1, 512, 512, 3])}
    m.graph.inputs = [tensors["input"]]
    needed = {f"{key}_{stride}" for key in ["cls", "obj", "bbox"] for stride in STRIDES}
    for node in reversed(g.node):
        if node.output[0] in needed:
            needed.update(node.input)
    for node in g.node:
        name = node.output[0]
        if name not in needed:
            continue
        kind = node.op_type
        params = {a.name: onnx.helper.get_attribute_value(a) for a in node.attribute}
        source = tensors[node.input[0]]
        shape = m.shape(source)
        if kind in ("Transpose", "Reshape"):
            # All convolutions already emit NHWC. Keep each level spatial until the final output.
            tensors[name] = source
            continue
        _, h, w, channels = shape
        if kind == "Conv":
            _, weights, bias = node.input
            kernel = values[weights]
            group = params["group"]
            st = params["strides"][0]
            depth = group != 1
            opt = s.DepthwiseConv2DOptionsT() if depth else s.Conv2DOptionsT()
            if depth:
                assert group == kernel.shape[0] == channels
                opt.depthMultiplier = 1
            opt.padding = s.Padding.SAME
            if st == 2:
                # ONNX pads the top and left for this 3x3 kernel. TF SAME
                # puts the single required extra sample on the opposite edges.
                padding = m.tensor(name + "/padding", [4, 2], np.int32([[0, 0], [1, 0], [1, 0], [0, 0]]))
                padded = m.tensor(name + "/pad", [1, h + 1, w + 1, channels])
                source = m.operation(OP.PAD, [source, padding], padded, s.PadOptionsT())
                opt.padding = s.Padding.VALID
            opt.strideH = opt.strideW = st
            matrix = kernel.transpose(1, 2, 3, 0) if depth else kernel.transpose(0, 2, 3, 1)
            filt = m.tensor(weights, matrix.shape, matrix)
            offset = m.tensor(bias, values[bias].shape, values[bias])
            out = m.tensor(name, [1, h // st, w // st, len(values[bias])])
            m.operation(OP.DEPTHWISE_CONV_2D if depth else OP.CONV_2D, [source, filt, offset], out, opt)
        elif kind == "MaxPool":
            opt = s.Pool2DOptionsT()
            opt.padding = s.Padding.VALID
            opt.strideH = opt.strideW = opt.filterHeight = opt.filterWidth = 2
            out = m.tensor(name, [1, h // 2, w // 2, channels])
            m.operation(OP.MAX_POOL_2D, [source], out, opt)
        elif kind == "Resize":
            size = m.tensor(name + "/size", [2], np.int32([2 * h, 2 * w]))
            out = m.tensor(name, [1, h * 2, w * 2, channels])
            m.operation(OP.RESIZE_NEAREST_NEIGHBOR, [source, size], out, s.ResizeNearestNeighborOptionsT())
        elif kind in ("Sigmoid", "Relu"):
            out = m.tensor(name, shape)
            m.operation(OP.LOGISTIC if kind == "Sigmoid" else OP.RELU, [source], out)
        elif kind == "Add":
            out = m.tensor(name, shape)
            m.operation(OP.ADD, [source, tensors[node.input[1]]], out, s.AddOptionsT())
        else:
            raise ValueError(kind)
        tensors[name] = out
    levels = []
    for stride in STRIDES:
        n = 512 // stride
        score = m.tensor(f"score{stride}", [1, n, n, 1])
        m.operation(OP.MUL, [tensors[f"cls_{stride}"], tensors[f"obj_{stride}"]], score, s.MulOptionsT())
        rows = m.tensor(f"boxes{stride}", [1, n, n, 5])
        opt = s.ConcatenationOptionsT()
        opt.axis = 3
        m.operation(OP.CONCATENATION, [score, tensors[f"bbox_{stride}"]], rows, opt)
        shape = [1, n * n, 5]
        opt = s.ReshapeOptionsT()
        opt.newShape = shape
        levels.append(m.operation(OP.RESHAPE, [rows], m.tensor(f"rows{stride}", shape), opt))
    final = m.tensor("proposals", [1, sum((512 // n) ** 2 for n in STRIDES), 5])
    opt = s.ConcatenationOptionsT()
    opt.axis = 1
    m.operation(OP.CONCATENATION, levels, final, opt)
    m.graph.outputs = [final]
    builder = flatbuffers.Builder(1024)
    builder.Finish(m.model.Pack(builder), file_identifier=b"TFL3")
    return bytes(builder.Output())


def validate(data):
    net = cv2.dnn.readNet(str(SOURCE))
    names = net.getUnconnectedOutLayersNames()
    model = Interpreter(model_content=data, num_threads=1)
    model.allocate_tensors()
    names_in = ["demo/portrait.webp"]
    tests = {
        name: cv2.resize(cv2.imread(str(ROOT / name)), (512, 512)).astype(np.float32) for name in names_in
    }
    tests["noise"] = np.random.default_rng(712).uniform(0, 255, (512, 512, 3)).astype(np.float32)
    errors = {}
    for key, frame in tests.items():
        net.setInput(cv2.dnn.blobFromImage(frame))
        reference = dict(zip(names, net.forward(names), strict=True))
        levels = [
            np.concatenate(
                [reference[f"cls_{st}"] * reference[f"obj_{st}"], reference[f"bbox_{st}"]], axis=-1
            )
            for st in STRIDES
        ]
        expected = np.concatenate(levels, axis=1)
        model.set_tensor(model.get_input_details()[0]["index"], frame[None])
        model.invoke()
        actual = model.get_tensor(model.get_output_details()[0]["index"])
        np.testing.assert_allclose(actual, expected, atol=5e-5, rtol=0)
        error = abs(actual - expected)
        errors[key] = {
            "max_score_product_error": float(error[:, :, 0].max()),
            "max_offset_error": float(error[:, :, 1:].max()),
        }
    return errors


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--model", type=Path, default=ROOT / "runs/yunet.tflite")
    cli.add_argument("--report", type=Path, default=ROOT / "runs/yunet-export.json")
    args = cli.parse_args()
    args.model.parent.mkdir(parents=True, exist_ok=True)
    args.report.parent.mkdir(parents=True, exist_ok=True)
    data = build()
    result = {
        "source_sha256": SOURCE_SHA,
        "sha256": hashlib.sha256(data).hexdigest(),
        "bytes": len(data),
        "tests": validate(data),
    }
    args.model.write_bytes(data)
    args.report.write_text(json.dumps(result, indent=2) + "\n")
    print(result)


if __name__ == "__main__":
    main()
