package com.hkmahjong.lab;

import android.content.Context;
import android.content.res.AssetFileDescriptor;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.RectF;

import org.json.JSONArray;
import org.json.JSONObject;
import org.tensorflow.lite.Interpreter;

import java.io.FileInputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.MappedByteBuffer;
import java.nio.channels.FileChannel;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;

/**
 * Offline on-device YOLOv8/11 TensorFlow Lite detector for 34 Mahjong tile types.
 * Runs 100% locally on Android ARM64/ARMv7 CPU with zero network access.
 */
public class TileDetector {
    private static final String MODEL_ASSET = "models/mahjong_tiles.tflite";
    private static final int INPUT_SIZE = 640;
    private static final float CONF_THRESHOLD = 0.35f;
    private static final float IOU_THRESHOLD = 0.45f;

    // Maps model class index (0..36) to hk-mahjong-lab tile index (0..33):
    // 0-8: 1m-9m, 9-17: 1p-9p, 18-26: 1s-9s, 27-30: E/S/W/N, 31-33: Wh/G/R
    private static final int[] CLASS_TO_HK_TILE = new int[] {
            0,  9, 18, 27, // 1m, 1p, 1s, E
            1, 10, 19, 28, // 2m, 2p, 2s, S
            2, 11, 20, 29, // 3m, 3p, 3s, W
            3, 12, 21, 30, // 4m, 4p, 4s, N
            4, 13, 22, 31, // 5m, 5p, 5s, Wh
            5, 14, 23, 32, // 6m, 6p, 6s, G
            6, 15, 24, 33, // 7m, 7p, 7s, R
            7, 16, 25,     // 8m, 8p, 8s
            8, 17, 26,     // 9m, 9p, 9s
            4, 13, 22      // red 5m, 5p, 5s -> 5m, 5p, 5s in HK Mahjong
    };

    private Interpreter interpreter;
    private int inputW = INPUT_SIZE;
    private int inputH = INPUT_SIZE;
    private boolean inputIsNchw = false;

    public synchronized void ensureLoaded(Context context) throws IOException {
        if (interpreter != null) return;
        MappedByteBuffer model = loadModelFile(context, MODEL_ASSET);
        Interpreter.Options opts = new Interpreter.Options();
        opts.setNumThreads(Math.min(4, Math.max(2, Runtime.getRuntime().availableProcessors())));
        interpreter = new Interpreter(model, opts);

        int[] inShape = interpreter.getInputTensor(0).shape();
        if (inShape.length == 4) {
            if (inShape[1] == 3) {
                inputIsNchw = true;
                inputH = inShape[2];
                inputW = inShape[3];
            } else {
                inputIsNchw = false;
                inputH = inShape[1];
                inputW = inShape[2];
            }
        }
    }

    private static MappedByteBuffer loadModelFile(Context context, String assetPath) throws IOException {
        AssetFileDescriptor afd = context.getAssets().openFd(assetPath);
        try (FileInputStream fis = new FileInputStream(afd.getFileDescriptor());
             FileChannel channel = fis.getChannel()) {
            return channel.map(FileChannel.MapMode.READ_ONLY, afd.getStartOffset(), afd.getDeclaredLength());
        } finally {
            afd.close();
        }
    }

    private static class Box {
        float x, y, w, h; // normalized [0, 1] in original image coordinates
        int tile;
        float conf;
    }

    public synchronized String detectJson(Context context, Bitmap src) {
        long t0 = System.currentTimeMillis();
        try {
            ensureLoaded(context);

            int srcW = src.getWidth();
            int srcH = src.getHeight();
            float scale = Math.min((float) inputW / srcW, (float) inputH / srcH);
            int newW = Math.round(srcW * scale);
            int newH = Math.round(srcH * scale);
            float padX = (inputW - newW) / 2.0f;
            float padY = (inputH - newH) / 2.0f;

            Bitmap letterbox = Bitmap.createBitmap(inputW, inputH, Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(letterbox);
            canvas.drawColor(Color.rgb(114, 114, 114));
            canvas.drawBitmap(src, null, new RectF(padX, padY, padX + newW, padY + newH), null);

            int[] pixels = new int[inputW * inputH];
            letterbox.getPixels(pixels, 0, inputW, 0, 0, inputW, inputH);
            letterbox.recycle();

            ByteBuffer inputBuf = ByteBuffer.allocateDirect(4 * inputW * inputH * 3);
            inputBuf.order(ByteOrder.nativeOrder());
            if (!inputIsNchw) {
                for (int px : pixels) {
                    inputBuf.putFloat(((px >> 16) & 0xFF) / 255.0f);
                    inputBuf.putFloat(((px >> 8) & 0xFF) / 255.0f);
                    inputBuf.putFloat((px & 0xFF) / 255.0f);
                }
            } else {
                int plane = inputW * inputH;
                for (int c = 0; c < 3; c++) {
                    int shift = (2 - c) * 8;
                    for (int i = 0; i < plane; i++) {
                        inputBuf.putFloat(((pixels[i] >> shift) & 0xFF) / 255.0f);
                    }
                }
            }
            inputBuf.rewind();

            int[] outShape = interpreter.getOutputTensor(0).shape();
            // Typical YOLOv8/11 TFLite output: [1, C, N] e.g. [1, 41, 8400] or [1, N, C]
            int dim1 = outShape[1];
            int dim2 = outShape[2];
            float[][][] out = new float[1][dim1][dim2];
            interpreter.run(inputBuf, out);

            boolean channelsFirst = dim1 < dim2;
            int channels = channelsFirst ? dim1 : dim2;
            int anchors = channelsFirst ? dim2 : dim1;
            int numClasses = Math.min(channels - 4, CLASS_TO_HK_TILE.length);

            List<Box> raw = new ArrayList<>();
            for (int i = 0; i < anchors; i++) {
                float bestConf = 0f;
                int bestCls = -1;
                for (int c = 0; c < numClasses; c++) {
                    float conf = channelsFirst ? out[0][4 + c][i] : out[0][i][4 + c];
                    if (conf > bestConf) {
                        bestConf = conf;
                        bestCls = c;
                    }
                }
                if (bestConf < CONF_THRESHOLD || bestCls < 0) continue;

                float cx = channelsFirst ? out[0][0][i] : out[0][i][0];
                float cy = channelsFirst ? out[0][1][i] : out[0][i][1];
                float bw = channelsFirst ? out[0][2][i] : out[0][i][2];
                float bh = channelsFirst ? out[0][3][i] : out[0][i][3];

                // Ultralytics TFLite may output normalized [0..1] or pixel [0..inputSize] coords
                if (cx <= 1.5f && cy <= 1.5f && bw <= 1.5f && bh <= 1.5f) {
                    cx *= inputW;
                    cy *= inputH;
                    bw *= inputW;
                    bh *= inputH;
                }

                // Undo letterbox padding back to normalized [0..1] of original image
                float origX = (cx - padX) / newW;
                float origY = (cy - padY) / newH;
                float origW = bw / newW;
                float origH = bh / newH;
                if (origX < 0f || origX > 1f || origY < 0f || origY > 1f) continue;

                Box b = new Box();
                b.x = origX;
                b.y = origY;
                b.w = origW;
                b.h = origH;
                b.tile = CLASS_TO_HK_TILE[bestCls];
                b.conf = bestConf;
                raw.add(b);
            }

            List<Box> kept = nms(raw, IOU_THRESHOLD);
            long elapsed = System.currentTimeMillis() - t0;

            JSONArray arr = new JSONArray();
            for (Box b : kept) {
                JSONObject o = new JSONObject();
                o.put("tile", b.tile);
                o.put("x", Math.round(b.x * 10000.0) / 10000.0);
                o.put("y", Math.round(b.y * 10000.0) / 10000.0);
                o.put("w", Math.round(b.w * 10000.0) / 10000.0);
                o.put("h", Math.round(b.h * 10000.0) / 10000.0);
                o.put("conf", Math.round(b.conf * 1000.0) / 1000.0);
                arr.put(o);
            }

            JSONObject res = new JSONObject();
            res.put("ok", true);
            res.put("elapsed_ms", elapsed);
            res.put("detections", arr);
            return res.toString();
        } catch (Throwable e) {
            try {
                JSONObject err = new JSONObject();
                err.put("ok", false);
                err.put("error", e.getClass().getSimpleName() + ": " + e.getMessage());
                return err.toString();
            } catch (Exception ignored) {
                return "{\"ok\":false,\"error\":\"detector error\"}";
            }
        }
    }

    private static List<Box> nms(List<Box> boxes, float iouThresh) {
        Collections.sort(boxes, new Comparator<Box>() {
            @Override
            public int compare(Box a, Box b) {
                return Float.compare(b.conf, a.conf);
            }
        });
        List<Box> kept = new ArrayList<>();
        for (Box cand : boxes) {
            boolean suppressed = false;
            for (Box k : kept) {
                // Class-agnostic NMS avoids duplicate overlapping boxes on the same physical tile
                if (iou(cand, k) > iouThresh) {
                    suppressed = true;
                    break;
                }
            }
            if (!suppressed) kept.add(cand);
        }
        return kept;
    }

    private static float iou(Box a, Box b) {
        float ax1 = a.x - a.w * 0.5f, ay1 = a.y - a.h * 0.5f;
        float ax2 = a.x + a.w * 0.5f, ay2 = a.y + a.h * 0.5f;
        float bx1 = b.x - b.w * 0.5f, by1 = b.y - b.h * 0.5f;
        float bx2 = b.x + b.w * 0.5f, by2 = b.y + b.h * 0.5f;
        float ix1 = Math.max(ax1, bx1), iy1 = Math.max(ay1, by1);
        float ix2 = Math.min(ax2, bx2), iy2 = Math.min(ay2, by2);
        float inter = Math.max(0f, ix2 - ix1) * Math.max(0f, iy2 - iy1);
        float union = a.w * a.h + b.w * b.h - inter;
        return union <= 0f ? 0f : inter / union;
    }
}
