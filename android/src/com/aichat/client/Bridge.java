package com.aichat.client;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.Vibrator;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.Toast;

import org.json.JSONObject;

import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * JS <-> Java 桥。每个调用带唯一 id，结果通过 window.__nativeResult(id, ok, jsonString) 回传；
 * 流式事件通过 window.__nativeEvent(id, jsonString) 回传。
 * 所有 net.* 都在后台线程执行，安全相关方法同步执行（体积小）。
 */
public class Bridge {

    private static final String TAG = "AiChatBridge";

    private final MainActivity activity;
    private final WebView webView;
    // N-19：有界线程池，避免大量并发请求把线程数打满
    private final ExecutorService io = Executors.newFixedThreadPool(4);
    private final Map<String, Net.CancelToken> streams = new HashMap<>();
    // 流式增量合并：模型 API 每秒可能推几十上百个小片段，逐个 evaluateJavascript
    // 会挤占 WebView UI 线程，导致点击/滚动发卡。这里聚合约 55ms 再推给 JS。
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Map<String, StringBuilder> deltaBufs = new HashMap<>();
    private final Set<String> deltaScheduled = new HashSet<>();

    Bridge(MainActivity activity, WebView webView) {
        this.activity = activity;
        this.webView = webView;
    }

    /* ---------------- 入口 ---------------- */
    @JavascriptInterface
    public void call(final String id, final String method, final String argsJson) {
        JSONObject args;
        try {
            args = new JSONObject(argsJson == null || argsJson.length() == 0 ? "{}" : argsJson);
        } catch (Exception e) {
            deliverError(id, "unknown", "参数不是合法 JSON");
            return;
        }
        try {
            dispatch(id, method == null ? "" : method, args);
        } catch (Throwable t) {
            Log.e(TAG, "bridge dispatch failed: " + method, t);
            deliverError(id, "unknown", String.valueOf(t.getMessage()));
        }
    }

    private void dispatch(final String id, final String method, final JSONObject args) {
        // P1-14（SEC-01）：只接受来自本地页面 https://app.local/ 的调用，防止被注入/外链页面调用桥。
        // 注意：这里运行在 JavaBridge 线程，不能调用 WebView.getUrl()（Android 9 / WebView 70 会抛
        // "A WebView method was called on thread 'JavaBridge'"），改用 MainActivity 缓存的页面 URL。
        String pageUrl = activity == null ? null : activity.currentPageUrl();
        if (pageUrl == null || !pageUrl.startsWith("https://" + MainActivity.HOST + "/")) {
            deliverError(id, "forbidden", "非法调用来源");
            return;
        }
        switch (method) {
            case "app.info":
                deliver(id, true, appInfo());
                return;
            case "app.setBackGuard":
                deliverOk(id);
                return;

            /* ---- 主动消息本地通知（v1.2.0） ---- */
            case "notify.schedule": {
                boolean ok = NotificationHelper.schedule(activity, args.optLong("delayMs", 60L * 60L * 1000L),
                        args.optString("title", "AI 聊天"), args.optString("body", ""));
                if (ok) deliverOk(id);
                else deliverError(id, "notify", "系统拒绝了后台提醒排期（可能未授权通知或被系统限制）");
                return;
            }
            case "notify.cancel":
                NotificationHelper.cancel(activity);
                deliverOk(id);
                return;
            case "notify.status": {
                JSONObject out = new JSONObject();
                try {
                    out.put("permission", NotificationHelper.permission(activity));
                    out.put("supported", android.os.Build.VERSION.SDK_INT >= 26);
                } catch (Exception e) {
                    deliverError(id, "unknown", "读取通知状态失败");
                    return;
                }
                deliver(id, true, out);
                return;
            }
            case "notify.requestPermission":
                activity.requestNotificationPermission(id);
                return;

            /* ---- 安全存储 ---- */
            case "secure.set":
                deliver(id, true, SecureStore.set(activity, args.optString("key", ""), args.optString("value", "")));
                return;
            case "secure.has": {
                // P1-14（SEC-01）：只回「是否已配置 Key」，明文 Key 不进入 JS
                JSONObject o = new JSONObject();
                try {
                    o.put("ok", SecureStore.has(activity, args.optString("key", "")));
                } catch (Exception e) {
                    try { o.put("ok", false); } catch (Exception ignore) { }
                }
                deliver(id, true, o);
                return;
            }
            case "secure.del":
                deliver(id, true, SecureStore.del(activity, args.optString("key", "")));
                return;

            /* ---- UI ---- */
            case "ui.toast":
                toast(args.optString("text", ""), args.optString("type", "info"));
                deliverOk(id);
                return;
            case "ui.copy": {
                final String text = args.optString("text", "");
                activity.runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        try {
                            ClipboardManager cm = (ClipboardManager) activity.getSystemService(Context.CLIPBOARD_SERVICE);
                            if (cm != null) {
                                cm.setPrimaryClip(ClipData.newPlainText("AI 聊天", text));
                                deliverOk(id);
                                return;
                            }
                        } catch (Exception ignore) { }
                        JSONObject r = new JSONObject();
                        try { r.put("ok", false); } catch (Exception ignore) { }
                        deliver(id, true, r);
                    }
                });
                return;
            }
            case "ui.vibrate": {
                try {
                    Vibrator v = (Vibrator) activity.getSystemService(Context.VIBRATOR_SERVICE);
                    if (v != null && v.hasVibrator()) v.vibrate(Math.max(5, Math.min(120, args.optInt("ms", 15))));
                } catch (Exception ignore) { }
                deliverOk(id);
                return;
            }
            case "ui.statusBar": {
                activity.setStatusBarStyle(args.optString("color", "#EDEDED"), args.optBoolean("dark", true));
                deliverOk(id);
                return;
            }
            case "ui.pickImage": {
                boolean slice = args.optBoolean("slice", false);
                int target = slice ? args.optInt("maxWidth", 1200) : args.optInt("maxSide", 1024);
                activity.pickImage(id, target, args.optInt("quality", 88), slice);
                return;
            }

            /* ---- 文件 ---- */
            case "file.import":
                activity.pickImport(id);
                return;
            case "file.export":
                activity.exportFile(id, args.optString("name", "aichat-export.json"), args.optString("data", ""));
                return;

            /* ---- 网络 ---- */
            case "net.test":
            case "net.models":
                if (!injectKey(id, args)) return;
                io.execute(new Runnable() {
                    @Override
                    public void run() {
                        deliver(id, true, Net.models(args));
                    }
                });
                return;
            case "net.chat":
                if (!injectKey(id, args)) return;
                io.execute(new Runnable() {
                    @Override
                    public void run() {
                        deliver(id, true, Net.chat(args));
                    }
                });
                return;
            case "net.stream":
                if (!injectKey(id, args)) return;
                startStream(id, args);
                return;
            case "net.abort": {
                final String sid = args.optString("id", "");
                Net.CancelToken token;
                synchronized (streams) {
                    token = streams.remove(sid);
                }
                if (token != null) token.cancel();
                deliverOk(id);
                return;
            }
            default:
                deliverOk(id);
        }
    }

    /* ---------------- 网络：Key 只在原生侧读取（P1-14 SEC-01） ---------------- */
    private boolean injectKey(final String id, final JSONObject args) {
        String providerId = args.optString("providerId", "");
        if (providerId.length() == 0) {
            deliverError(id, "nokey", "缺少 providerId：API Key 只能由本机安全存储按接口编号提供");
            return false;
        }
        String key = SecureStore.get(activity, "key:" + providerId);
        try {
            args.put("apiKey", key == null ? "" : key);
        } catch (Exception ignore) { }
        if ((key == null || key.length() == 0) && !args.optBoolean("allowNoKey", false)) {
            deliverError(id, "nokey", "缺少 API Key");
            return false;
        }
        return true;
    }

    /* ---------------- 流式 ---------------- */
    private void startStream(final String id, final JSONObject args) {
        final Net.CancelToken token = new Net.CancelToken();
        synchronized (streams) {
            streams.put(id, token);
        }
        io.execute(new Runnable() {
            @Override
            public void run() {
                Net.stream(args, new Net.StreamSink() {
                    @Override
                    public void onDelta(String text) {
                        queueDelta(id, text);
                    }

                    @Override
                    public void onUsage(JSONObject usage) {
                        flushDelta(id);
                        JSONObject ev = baseEvent("usage");
                        try { ev.put("usage", usage); } catch (Exception ignore) { }
                        postEvent(id, ev);
                    }

                    @Override
                    public void onDone(JSONObject usage) {
                        flushDelta(id);
                        cleanup(id);
                        JSONObject ev = baseEvent("done");
                        try { ev.put("usage", usage == null ? new JSONObject() : usage); } catch (Exception ignore) { }
                        postEvent(id, ev);
                    }

                    @Override
                    public void onError(JSONObject error) {
                        flushDelta(id);
                        cleanup(id);
                        JSONObject ev = baseEvent("error");
                        try { ev.put("error", error == null ? new JSONObject() : error); } catch (Exception ignore) { }
                        postEvent(id, ev);
                    }
                }, token);
            }
        });
    }

    /* ---------------- 流式增量合并 ---------------- */
    private void queueDelta(final String id, String text) {
        if (text == null || text.length() == 0) return;
        boolean schedule = false;
        synchronized (deltaBufs) {
            StringBuilder b = deltaBufs.get(id);
            if (b == null) {
                b = new StringBuilder();
                deltaBufs.put(id, b);
            }
            b.append(text);
            if (!deltaScheduled.contains(id)) {
                deltaScheduled.add(id);
                schedule = true;
            }
        }
        if (schedule) {
            mainHandler.postDelayed(new Runnable() {
                @Override
                public void run() {
                    flushDelta(id);
                }
            }, 55);
        }
    }

    private void flushDelta(String id) {
        StringBuilder b;
        synchronized (deltaBufs) {
            b = deltaBufs.remove(id);
            deltaScheduled.remove(id);
        }
        if (b == null || b.length() == 0) return;
        event(id, "delta", "text", b.toString());
    }

    private void cleanup(String id) {
        synchronized (streams) {
            streams.remove(id);
        }
        synchronized (deltaBufs) {
            deltaBufs.remove(id);
            deltaScheduled.remove(id);
        }
    }

    private JSONObject baseEvent(String type) {
        JSONObject ev = new JSONObject();
        try { ev.put("type", type); } catch (Exception ignore) { }
        return ev;
    }

    private void event(String id, String type, String key, String value) {
        JSONObject ev = baseEvent(type);
        try { ev.put(key, value); } catch (Exception ignore) { }
        postEvent(id, ev);
    }

    private void postEvent(final String id, final JSONObject ev) {
        webView.post(new Runnable() {
            @Override
            public void run() {
                eval("window.__nativeEvent(" + JSONObject.quote(id) + "," + JSONObject.quote(ev.toString()) + ");");
            }
        });
    }

    /* ---------------- 回传 ---------------- */
    void deliver(final String id, final boolean ok, final JSONObject payload) {
        final String json = payload == null ? "{}" : payload.toString();
        webView.post(new Runnable() {
            @Override
            public void run() {
                eval("window.__nativeResult(" + JSONObject.quote(id) + "," + (ok ? "true" : "false") + "," + JSONObject.quote(json) + ");");
            }
        });
    }

    void deliverError(String id, String code, String message) {
        JSONObject o = new JSONObject();
        try {
            o.put("code", code);
            o.put("message", message == null ? "" : message);
        } catch (Exception ignore) { }
        deliver(id, false, o);
    }

    void deliverOk(String id) {
        JSONObject o = new JSONObject();
        try { o.put("ok", true); } catch (Exception ignore) { }
        deliver(id, true, o);
    }

    private void eval(final String js) {
        try {
            webView.evaluateJavascript(js, null);
        } catch (Exception e) {
            Log.w(TAG, "evaluateJavascript failed", e);
        }
    }

    /* ---------------- 杂项 ---------------- */
    private JSONObject appInfo() {
        JSONObject o = new JSONObject();
        try {
            o.put("version", activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0).versionName);
            o.put("package", activity.getPackageName());
            o.put("platform", "android");
            o.put("apiLevel", Build.VERSION.SDK_INT);
            o.put("device", Build.MANUFACTURER + " " + Build.MODEL);
            o.put("webview", Build.VERSION.SDK_INT >= 26 ? "modern" : "legacy");
        } catch (Exception ignore) { }
        return o;
    }

    private void toast(final String text, final String type) {
        activity.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    Toast.makeText(activity, text, "error".equals(type) ? Toast.LENGTH_LONG : Toast.LENGTH_SHORT).show();
                } catch (Exception ignore) { }
            }
        });
    }

    /** N-16：通知权限申请结果回传（有则 ok=true + permission 文案）。 */
    void notifyPermissionResult(final String id) {
        JSONObject o = new JSONObject();
        try {
            o.put("ok", true);
            o.put("permission", NotificationHelper.permission(activity));
        } catch (Exception ignore) { }
        deliver(id, true, o);
    }

    void shutdown() {
        synchronized (streams) {
            for (Net.CancelToken t : streams.values()) {
                if (t != null) t.cancel();
            }
            streams.clear();
        }
        io.shutdownNow();
    }
}
