package com.aichat.client;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.BitmapRegionDecoder;
import android.graphics.Rect;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * 单 Activity + WebView 壳。
 * 前端资源通过拦截 https://app.local/* 从 assets/www 读取，保证是正常 https origin
 * （IndexedDB / localStorage 可用）。网络请求全部走原生 Bridge（规避 CORS）。
 */
public class MainActivity extends Activity {

    private static final String TAG = "AiChat";
    static final String HOST = "app.local";
    private static final int REQ_IMAGE = 1001;
    private static final int REQ_IMPORT = 1002;
    private static final int REQ_NOTIFY = 1003;
    private static final int REQ_EXPORT = 1004;
    // 导入/导出统一的备份上限，与 db.js 的 DB.BACKUP_MAX_BYTES 保持一致（P1-4）
    private static final int MAX_BACKUP_BYTES = 32 * 1024 * 1024;

    private WebView webView;
    private Bridge bridge;
    // P1-14 的来源校验不能直接调 WebView.getUrl()：JavaBridge 线程调用会抛
    // "A WebView method was called on thread 'JavaBridge'"（Android 9 / WebView 70 实测）。
    // 这里在 WebViewClient 回调（UI 线程）里缓存当前页面 URL，供 Bridge 线程只读访问。
    private volatile String pageUrl = "https://" + HOST + "/index.html";
    private String pendingImageId;
    private int pendingImageMaxSide = 1024;
    private int pendingImageQuality = 88;
    private boolean pendingImageSlice = false;
    private String pendingImportId;
    private String pendingExportId;
    private String pendingExportName;
    private byte[] pendingExportBytes;
    private String pendingNotifyId;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // 10.03.1114：按用户要求取消 SEC-05 的 FLAG_SECURE，恢复系统截屏/录屏可用。
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            getWindow().setStatusBarColor(Color.parseColor("#EDEDED"));
            getWindow().setNavigationBarColor(Color.parseColor("#F7F7F7"));
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
        }

        FrameLayout root = new FrameLayout(this);
        root.setLayoutParams(new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        webView = new WebView(this);
        webView.setLayoutParams(new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        webView.setBackgroundColor(Color.parseColor("#F2F2F2"));
        root.addView(webView);
        setContentView(root);

        setupWebView();
        // 仅调试构建开放 chrome://inspect；发布版不暴露 WebView 调试端口。
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT
                && (getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true);
        }
        bridge = new Bridge(this, webView);
        webView.addJavascriptInterface(bridge, "AndroidBridge");
        webView.loadUrl("https://" + HOST + "/index.html");
    }

    private void setupWebView() {
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setTextZoom(100);
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        // SEC-11：禁止 WebView 加载混合内容（http 图片/脚本），只允许 https 与本地 data:
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            s.setOffscreenPreRaster(false);
        }

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                if (url != null) pageUrl = url;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (url != null) pageUrl = url;
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return serveAsset(request.getUrl());
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, String url) {
                return serveAsset(Uri.parse(url));
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return true;
                if (HOST.equals(uri.getHost())) return false;
                String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
                // SEC-19：外跳只放行 http/https，intent:/file:/javascript: 等一律拒绝
                if (!"http".equals(scheme) && !"https".equals(scheme)) {
                    Toast.makeText(MainActivity.this, "已拦截不支持的链接", Toast.LENGTH_SHORT).show();
                    return true;
                }
                try {
                    Intent i = new Intent(Intent.ACTION_VIEW, uri);
                    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(i);
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "无法打开链接", Toast.LENGTH_SHORT).show();
                }
                return true;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage cm) {
                // SEC-07：发布版不把网页 console 转发到 logcat，避免聊天内容落盘
                if (cm != null && (getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
                    Log.d(TAG, "console: " + cm.message() + " @" + cm.sourceId() + ":" + cm.lineNumber());
                }
                return true;
            }
        });
    }

    /** Bridge 来源校验用：返回缓存的当前页面 URL（可在任意线程安全读取）。 */
    String currentPageUrl() {
        return pageUrl;
    }

    private WebResourceResponse serveAsset(Uri uri) {
        if (uri == null) return null;
        if (!HOST.equals(uri.getHost())) return null;
        String path = uri.getPath();
        if (path == null || path.length() == 0 || "/".equals(path)) path = "/index.html";
        if (path.contains("..")) return notFound();
        String assetPath = "www" + path;
        InputStream is = null;
        try {
            try {
                is = getAssets().open(assetPath);
            } catch (IOException e1) {
                // 部分 Windows 上 aapt2 生成的 APK 里资产路径用反斜杠（www\js\x.js），
                // Android 的 AssetManager 会按字面名匹配，需要再试一次反斜杠形式。
                String alt = assetPath.replace('/', '\\');
                if (alt.equals(assetPath)) throw e1;
                Log.w(TAG, "asset retry backslash: " + alt);
                is = getAssets().open(alt);
            }
            String mime = guessMime(path);
            String encoding = isTextMime(mime) ? "UTF-8" : null;
            Map<String, String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-cache");
            return new WebResourceResponse(mime, encoding, 200, "OK", headers, is);
        } catch (IOException e) {
            Log.w(TAG, "asset miss: " + assetPath + " (" + e.getMessage() + ")");
            return notFound();
        }
    }

    private WebResourceResponse notFound() {
        Map<String, String> headers = new HashMap<>();
        headers.put("Content-Type", "text/plain; charset=utf-8");
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", headers,
                new ByteArrayInputStream("404 Not Found".getBytes(StandardCharsets.UTF_8)));
    }

    private static boolean isTextMime(String mime) {
        return mime.startsWith("text/") || mime.contains("javascript") || mime.contains("json") || mime.contains("svg") || mime.contains("xml");
    }

    private static String guessMime(String path) {
        String p = path.toLowerCase(Locale.US);
        String mime = android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext(p));
        if (mime != null && mime.length() > 0) return mime;
        if (p.endsWith(".js")) return "application/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".webp")) return "image/webp";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
        return "application/octet-stream";
    }

    private static String ext(String path) {
        int i = path.lastIndexOf('.');
        return i >= 0 ? path.substring(i + 1) : "";
    }

    /* ---------------- 图片选择（头像） ---------------- */
    void pickImage(final String requestId) { pickImage(requestId, 1024, 88, false); }

    void pickImage(final String requestId, final int maxSide, final int quality) {
        pickImage(requestId, maxSide, quality, false);
    }

    void pickImage(final String requestId, final int maxSide, final int quality, final boolean slice) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                // N-15：并发选图会错配 requestId，直接拒绝后一次请求
                if (pendingImageId != null) {
                    bridge.deliverError(requestId, "busy", "上一次图片选择尚未结束");
                    return;
                }
                pendingImageId = requestId;
                pendingImageMaxSide = Math.max(64, Math.min(2048, maxSide));
                pendingImageQuality = Math.max(40, Math.min(95, quality));
                pendingImageSlice = slice;
                Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                intent.setType("image/*");
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                try {
                    startActivityForResult(Intent.createChooser(intent, "选择头像"), REQ_IMAGE);
                } catch (Exception e) {
                    pendingImageId = null;
                    bridge.deliverError(requestId, "unknown", "无法打开图片选择器");
                }
            }
        });
    }

    /* ---------------- 文件导入（备份） ---------------- */
    void pickImport(final String requestId) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                // N-15：并发导入同样拒绝，避免 pendingImportId 被覆盖
                if (pendingImportId != null) {
                    bridge.deliverError(requestId, "busy", "上一次文件选择尚未结束");
                    return;
                }
                pendingImportId = requestId;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.setType("*/*");
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                try {
                    startActivityForResult(intent, REQ_IMPORT);
                } catch (Exception e) {
                    pendingImportId = null;
                    bridge.deliverError(requestId, "unknown", "无法打开文件选择器");
                }
            }
        });
    }

    /* ---------------- 文件导出（SAF：用户选择保存位置，P1-3） ---------------- */
    /** SEC-08：导出文件名只取 basename，去掉路径分隔符/控制字符与 ..，并强制 .json 后缀。 */
    private static String safeExportName(String name) {
        String n = name == null ? "" : name;
        int slash = Math.max(n.lastIndexOf('/'), n.lastIndexOf('\\'));
        if (slash >= 0) n = n.substring(slash + 1);
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < n.length(); i++) {
            char c = n.charAt(i);
            if (c < 32 || c == '/' || c == '\\' || c == ':' || c == '*' || c == '?'
                    || c == '"' || c == '<' || c == '>' || c == '|') continue;
            sb.append(c);
        }
        n = sb.toString().replace("..", "").trim();
        if (n.length() == 0) n = "aichat-backup.json";
        if (n.length() > 80) n = n.substring(0, 80);
        if (!n.toLowerCase().endsWith(".json")) n = n + ".json";
        return n;
    }

    void exportFile(final String requestId, final String name, final String data) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (pendingExportId != null) {
                    bridge.deliverError(requestId, "busy", "上一次导出尚未结束");
                    return;
                }
                String fileName = safeExportName(name);
                byte[] bytes;
                try {
                    bytes = data == null ? new byte[0] : data.getBytes(StandardCharsets.UTF_8);
                } catch (Exception e) {
                    bridge.deliverError(requestId, "unknown", "导出失败：" + e.getMessage());
                    return;
                }
                if (bytes.length > MAX_BACKUP_BYTES) {
                    bridge.deliverError(requestId, "unknown", "备份体积超过 32MB 上限，无法导出");
                    return;
                }
                pendingExportId = requestId;
                pendingExportName = fileName;
                pendingExportBytes = bytes;
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("application/json");
                intent.putExtra(Intent.EXTRA_TITLE, fileName);
                try {
                    startActivityForResult(intent, REQ_EXPORT);
                } catch (Exception e) {
                    pendingExportId = null;
                    pendingExportName = null;
                    pendingExportBytes = null;
                    bridge.deliverError(requestId, "unknown", "无法打开保存位置选择器");
                }
            }
        });
    }

    private void handleExportResult(final String id, final String name, final byte[] bytes, final Uri uri) {
        new Thread(new Runnable() {
            @Override
            public void run() {
                OutputStream os = null;
                try {
                    os = getContentResolver().openOutputStream(uri, "wt");
                    if (os == null) throw new IOException("无法写入所选位置");
                    os.write(bytes == null ? new byte[0] : bytes);
                    os.flush();
                    os.close();
                    os = null;
                    JSONObject r = new JSONObject();
                    r.put("ok", true);
                    r.put("name", name == null ? "backup.json" : name);
                    bridge.deliver(id, true, r);
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            Toast.makeText(MainActivity.this, "已导出到你选择的位置", Toast.LENGTH_SHORT).show();
                        }
                    });
                } catch (Exception e) {
                    try { if (os != null) os.close(); } catch (Exception ignore) { }
                    bridge.deliverError(id, "unknown", "导出失败：" + e.getMessage());
                }
            }
        }).start();
    }

    /** N-16：通知权限必须在主线程申请，并把结果回传给对应 JS 调用。 */
    void requestNotificationPermission(final String requestId) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (Build.VERSION.SDK_INT < 33) {
                    if (bridge != null) bridge.notifyPermissionResult(requestId);
                    return;
                }
                try {
                    if (checkSelfPermission("android.permission.POST_NOTIFICATIONS")
                            == android.content.pm.PackageManager.PERMISSION_GRANTED) {
                        if (bridge != null) bridge.notifyPermissionResult(requestId);
                        return;
                    }
                    pendingNotifyId = requestId;
                    requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, REQ_NOTIFY);
                } catch (Throwable t) {
                    Log.w(TAG, "request notification permission failed", t);
                    if (bridge != null) bridge.deliverError(requestId, "notify", "无法申请通知权限");
                }
            }
        });
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_NOTIFY) {
            String id = pendingNotifyId;
            pendingNotifyId = null;
            if (bridge != null && id != null) bridge.notifyPermissionResult(id);
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_IMAGE) {
            String id = pendingImageId;
            pendingImageId = null;
            int maxSide = pendingImageMaxSide;
            int quality = pendingImageQuality;
            boolean slice = pendingImageSlice;
            pendingImageMaxSide = 1024;
            pendingImageQuality = 88;
            pendingImageSlice = false;
            if (id == null) return;
            if (resultCode != RESULT_OK || data == null || data.getData() == null) {
                bridge.deliverError(id, "cancel", "已取消选择");
                return;
            }
            handleImageResult(id, data.getData(), maxSide, quality, slice);
        } else if (requestCode == REQ_IMPORT) {
            String id = pendingImportId;
            pendingImportId = null;
            if (id == null) return;
            if (resultCode != RESULT_OK || data == null || data.getData() == null) {
                bridge.deliverError(id, "cancel", "已取消导入");
                return;
            }
            handleImportResult(id, data.getData());
        } else if (requestCode == REQ_EXPORT) {
            String id = pendingExportId;
            String fileName = pendingExportName;
            byte[] bytes = pendingExportBytes;
            pendingExportId = null;
            pendingExportName = null;
            pendingExportBytes = null;
            if (id == null) return;
            if (resultCode != RESULT_OK || data == null || data.getData() == null) {
                bridge.deliverError(id, "cancel", "已取消导出");
                return;
            }
            handleExportResult(id, fileName, bytes, data.getData());
        }
    }

    private void handleImageResult(final String id, final Uri uri, final int targetMaxSide, final int quality, final boolean slice) {
        new Thread(new Runnable() {
            @Override
            public void run() {
                if (slice) {
                    try {
                        handleSliceResult(id, uri, targetMaxSide, quality);
                    } catch (Exception e) {
                        try { bridge.deliverError(id, "unknown", "长截图处理失败：" + e.getMessage()); } catch (Exception ignore) {}
                    }
                    return;
                }
                try {
                    InputStream is = getContentResolver().openInputStream(uri);
                    BitmapFactory.Options opts = new BitmapFactory.Options();
                    opts.inJustDecodeBounds = true;
                    BitmapFactory.decodeStream(is, null, opts);
                    if (is != null) is.close();

                    int target = Math.max(64, Math.min(2048, targetMaxSide));
                    int sample = 1;
                    int maxSide = Math.max(opts.outWidth, opts.outHeight);
                    // 先解到不小于目标尺寸，再等比缩小，避免把截图解成糊图
                    while (sample * 2 <= maxSide && (maxSide / (sample * 2)) >= target) sample *= 2;
                    // 内存保护：解码后的像素总数控制在 800 万以内
                    while ((opts.outWidth / sample) * (opts.outHeight / sample) > 8000000) sample *= 2;

                    BitmapFactory.Options opts2 = new BitmapFactory.Options();
                    opts2.inSampleSize = sample;
                    is = getContentResolver().openInputStream(uri);
                    Bitmap bmp = BitmapFactory.decodeStream(is, null, opts2);
                    if (is != null) is.close();
                    if (bmp == null) {
                        bridge.deliverError(id, "unknown", "图片读取失败");
                        return;
                    }
                    int w = bmp.getWidth(), h = bmp.getHeight();
                    if (Math.max(w, h) > target) {
                        float scale = target / (float) Math.max(w, h);
                        Bitmap scaled = Bitmap.createScaledBitmap(bmp, Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)), true);
                        if (scaled != bmp) bmp.recycle();
                        bmp = scaled;
                    }
                    ByteArrayOutputStream bos = new ByteArrayOutputStream();
                    bmp.compress(Bitmap.CompressFormat.JPEG, Math.max(40, Math.min(95, quality)), bos);
                    bmp.recycle();
                    String b64 = Base64.encodeToString(bos.toByteArray(), Base64.NO_WRAP);
                    JSONObject r = new JSONObject();
                    r.put("dataUri", "data:image/jpeg;base64," + b64);
                    r.put("name", "avatar.jpg");
                    bridge.deliver(id, true, r);
                } catch (Exception e) {
                    bridge.deliverError(id, "unknown", "图片处理失败：" + e.getMessage());
                }
            }
        }).start();
    }

    /** 长截图：按宽度保持清晰，纵向切成若干条带，逐段 JPEG 编码。 */
    private void handleSliceResult(final String id, final Uri uri, final int targetMaxWidth, final int quality) throws Exception {
        int targetW = Math.max(360, Math.min(1600, targetMaxWidth));
        InputStream is = getContentResolver().openInputStream(uri);
        BitmapRegionDecoder dec = BitmapRegionDecoder.newInstance(is, false);
        if (is != null) is.close();
        if (dec == null) {
            bridge.deliverError(id, "unknown", "图片读取失败");
            return;
        }
        try {
            int srcW = dec.getWidth();
            int srcH = dec.getHeight();
            if (srcW <= 0 || srcH <= 0) {
                bridge.deliverError(id, "unknown", "图片尺寸异常");
                return;
            }
            float scale = Math.min(1f, targetW / (float) srcW);
            int outW = Math.max(1, Math.round(srcW * scale));
            int wantH = Math.max(1, outW * 2);
            int overlap = Math.max(1, Math.round(wantH * 0.06f));
            int n = (int) Math.ceil(srcH / (double) Math.max(1, wantH));
            if (n < 1) n = 1;
            if (n > 8) n = 8;
            int sliceH = (int) Math.ceil((srcH + (long) overlap * (n - 1)) / (double) n);
            if (sliceH < 16) sliceH = 16;
            int q = Math.max(50, Math.min(95, quality));
            JSONArray parts = new JSONArray();
            int y = 0;
            for (int i = 0; i < n && y < srcH; i++) {
                int h = Math.min(sliceH, srcH - y);
                if (h <= 0) break;
                Bitmap part = dec.decodeRegion(new Rect(0, y, srcW, y + h), null);
                if (part == null) break;
                int pw = part.getWidth(), ph = part.getHeight();
                if (pw != outW) {
                    int oh = Math.max(1, Math.round(ph * (outW / (float) pw)));
                    Bitmap scaled = Bitmap.createScaledBitmap(part, outW, oh, true);
                    if (scaled != part) part.recycle();
                    part = scaled;
                }
                ByteArrayOutputStream bos = new ByteArrayOutputStream();
                part.compress(Bitmap.CompressFormat.JPEG, q, bos);
                part.recycle();
                String b64 = Base64.encodeToString(bos.toByteArray(), Base64.NO_WRAP);
                parts.put("data:image/jpeg;base64," + b64);
                y += sliceH - overlap;
                if (i == n - 1) break;
            }
            if (parts.length() == 0) {
                bridge.deliverError(id, "unknown", "长截图切片失败");
                return;
            }
            JSONObject r = new JSONObject();
            r.put("dataUri", parts.getString(0));
            r.put("parts", parts);
            r.put("slices", parts.length());
            r.put("width", outW);
            r.put("height", outW > 0 ? Math.round(srcH * (outW / (float) srcW)) : srcH);
            r.put("name", "screenshot.jpg");
            bridge.deliver(id, true, r);
        } finally {
            dec.recycle();
        }
    }

    private void handleImportResult(final String id, final Uri uri) {
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    String name = "backup.json";
                    try {
                        android.database.Cursor c = getContentResolver().query(uri, null, null, null, null);
                        if (c != null) {
                            int idx = c.getColumnIndex(android.provider.OpenableColumns.DISPLAY_NAME);
                            if (idx >= 0 && c.moveToFirst()) name = c.getString(idx);
                            c.close();
                        }
                    } catch (Exception ignore) { }
                    InputStream is = getContentResolver().openInputStream(uri);
                    ByteArrayOutputStream bos = new ByteArrayOutputStream();
                    byte[] buf = new byte[8192];
                    int n;
                    int total = 0;
                    while ((n = is.read(buf)) > 0) {
                        bos.write(buf, 0, n);
                        total += n;
                        if (total > MAX_BACKUP_BYTES) throw new IOException("文件过大（超过 32MB）");
                    }
                    is.close();
                    JSONObject r = new JSONObject();
                    r.put("name", name);
                    r.put("data", new String(bos.toByteArray(), StandardCharsets.UTF_8));
                    bridge.deliver(id, true, r);
                } catch (Exception e) {
                    bridge.deliverError(id, "unknown", "读取文件失败：" + e.getMessage());
                }
            }
        }).start();
    }

    /* ---------------- 状态栏 ---------------- */
    void setStatusBarStyle(final String colorHex, final boolean darkTheme) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    int color = Color.parseColor(colorHex);
                    getWindow().setStatusBarColor(color);
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        getWindow().setNavigationBarColor(darkTheme ? Color.parseColor("#1c1c1e") : Color.parseColor("#F7F7F7"));
                    }
                    View decor = getWindow().getDecorView();
                    int flags = decor.getSystemUiVisibility();
                    if (!darkTheme) {
                        flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                    } else {
                        flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                    }
                    decor.setSystemUiVisibility(flags);
                } catch (Exception ignore) { }
            }
        });
    }

    /* ---------------- 返回键 ---------------- */
    @Override
    public void onBackPressed() {
        if (webView == null) { super.onBackPressed(); return; }
        webView.evaluateJavascript("(function(){try{return window.__handleBack?window.__handleBack():false}catch(e){return false}})()", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String value) {
                boolean handled = value != null && value.contains("true");
                if (!handled) finish();
            }
        });
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (webView != null) webView.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
    }

    @Override
    protected void onDestroy() {
        if (bridge != null) bridge.shutdown();
        if (webView != null) {
            try {
                webView.removeJavascriptInterface("AndroidBridge");
                webView.destroy();
            } catch (Exception ignore) { }
            webView = null;
        }
        super.onDestroy();
    }
}
