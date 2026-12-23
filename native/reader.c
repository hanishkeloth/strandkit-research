#include "skin.h"

int skin_read(const unsigned char *src, int w, int h, const float *face,
              const float *points, float *output) {
  return skin_measure(src, w, h, face, points, output, (unsigned char *)(output + 33));
}
