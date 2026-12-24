package io.github.ventureriderua.bpdiary;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.util.Base64;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.TextView;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final int SAVE = 1;
    private static final int OPEN = 2;
    private static final int MAX_IMPORT = 20 * 1024 * 1024;

    private WebView web;
    private Store store;
    private String pendingKind;
    private String pendingText;

    @Override
    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        store = new Store(this);
        try {
            web = new WebView(this);
        } catch (RuntimeException e) {
            /* System WebView is missing, disabled or being updated right now */
            TextView t = new TextView(this);
            t.setText(getResources().getIdentifier("webview", "string", getPackageName()));
            t.setTextSize(20);
            t.setPadding(48, 96, 48, 48);
            setContentView(t);
            return;
        }
        web.setBackgroundColor(isDark() ? Color.rgb(18, 25, 29) : Color.WHITE);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setBlockNetworkLoads(true);
        s.setSupportZoom(false);
        s.setTextZoom(Math.min(130, Math.round(100 * getResources().getConfiguration().fontScale)));
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return true;
            }

            /* Android 5 and 6 call this one */
            @Override
            @SuppressWarnings("deprecation")
            public boolean shouldOverrideUrlLoading(WebView v, String url) {
                return true;
            }
        });
        web.addJavascriptInterface(new Bridge(), "Native");
        setContentView(web);
        web.loadUrl("file:///android_asset/index.html");
    }

    @Override
    protected void onDestroy() {
        if (web != null) web.destroy();
        super.onDestroy();
    }

    @Override
    public void onConfigurationChanged(Configuration c) {
        super.onConfigurationChanged(c);
        js("App.themeChanged()");
    }

    @Override
    public void onBackPressed() {
        if (web == null) {
            super.onBackPressed();
            return;
        }
        web.evaluateJavascript("App.back()", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String handled) {
                if (!"true".equals(handled)) moveTaskToBack(true);
            }
        });
    }

    private boolean isDark() {
        return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }

    private void js(final String code) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (web != null && !isDestroyed()) web.evaluateJavascript(code, null);
            }
        });
    }

    /** The page shows the text for this key in its own language. */
    private void fail(String key) {
        js("App.fail(" + JSONObject.quote(key) + ")");
    }

    private void launch(final Intent i, final int code) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    if (code == 0) startActivity(i);
                    else startActivityForResult(i, code);
                } catch (ActivityNotFoundException e) {
                    fail("noApp");
                }
            }
        });
    }

    @Override
    protected void onActivityResult(int code, int result, Intent intent) {
        super.onActivityResult(code, result, intent);
        final Uri uri = result == RESULT_OK && intent != null ? intent.getData() : null;
        if (uri == null) return;
        if (code == SAVE) {
            final String kind = pendingKind;
            final String text = pendingText;
            pendingText = null;
            new Thread(new Runnable() {
                @Override
                public void run() {
                    js("App.saved(" + JSONObject.quote(String.valueOf(kind)) + "," + (text != null && write(uri, text)) + ")");
                }
            }).start();
        } else if (code == OPEN) {
            new Thread(new Runnable() {
                @Override
                public void run() {
                    String text = read(uri);
                    if (text == null) fail("notBackup");
                    else js("App.opened(" + JSONObject.quote(text) + ")");
                }
            }).start();
        }
    }

    private boolean write(Uri uri, String text) {
        try {
            OutputStream out = getContentResolver().openOutputStream(uri, "wt");
            if (out == null) return false;
            try {
                out.write(text.getBytes(StandardCharsets.UTF_8));
            } finally {
                out.close();
            }
            return true;
        } catch (IOException | RuntimeException e) {
            return false;
        }
    }

    private String read(Uri uri) {
        try {
            InputStream in = getContentResolver().openInputStream(uri);
            if (in == null) return null;
            try {
                ByteArrayOutputStream b = new ByteArrayOutputStream();
                byte[] buf = new byte[16384];
                int n;
                while ((n = in.read(buf)) > 0) {
                    b.write(buf, 0, n);
                    if (b.size() > MAX_IMPORT) return null;
                }
                return new String(b.toByteArray(), StandardCharsets.UTF_8);
            } finally {
                in.close();
            }
        } catch (IOException | RuntimeException e) {
            return null;
        }
    }

    /** Methods for the page. The WebView shows only the bundled page; the app has no internet permission. */
    final class Bridge {
        @JavascriptInterface
        public String load() {
            return store.load();
        }

        @JavascriptInterface
        public boolean save(String json) {
            return store.save(json);
        }

        @JavascriptInterface
        public void saveFile(String kind, String name, String mime, String text) {
            pendingKind = kind;
            pendingText = text;
            launch(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(mime).putExtra(Intent.EXTRA_TITLE, name), SAVE);
        }

        @JavascriptInterface
        public void openFile() {
            launch(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), OPEN);
        }

        @JavascriptInterface
        public void shareFile(String name, String mime, String text, String title) {
            send(name, mime, text.getBytes(StandardCharsets.UTF_8), title);
        }

        @JavascriptInterface
        public void sharePdf(String name, String base64, String title) {
            send(name, "application/pdf", Base64.decode(base64, Base64.DEFAULT), title);
        }

        private void send(String name, String mime, byte[] body, String title) {
            try {
                Uri uri = ShareProvider.put(MainActivity.this, name, body);
                Intent i = new Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM, uri).putExtra(Intent.EXTRA_SUBJECT, name);
                i.setClipData(ClipData.newRawUri(name, uri));
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                launch(Intent.createChooser(i, title), 0);
            } catch (IOException e) {
                fail("failT");
            }
        }

        @JavascriptInterface
        public void print(final String name) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    PrintManager pm = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                    if (pm == null) {
                        fail("noApp");
                        return;
                    }
                    try {
                        pm.print(name, web.createPrintDocumentAdapter(name), new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build());
                    } catch (RuntimeException e) {
                        fail("noApp");
                    }
                }
            });
        }

        @JavascriptInterface
        public boolean isDark() {
            return MainActivity.this.isDark();
        }

        @JavascriptInterface
        public void bars(final boolean dark) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    int bg = dark ? Color.rgb(18, 25, 29) : Color.WHITE;
                    web.setBackgroundColor(bg);
                    /* Android 5 always draws white status icons, so its bar stays dark. */
                    getWindow().setStatusBarColor(Build.VERSION.SDK_INT >= 23 ? bg : Color.rgb(34, 50, 59));
                    int flags = dark || Build.VERSION.SDK_INT < 23 ? 0 : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                    if (Build.VERSION.SDK_INT >= 26) {
                        getWindow().setNavigationBarColor(bg);
                        if (!dark) flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                    }
                    getWindow().getDecorView().setSystemUiVisibility(flags);
                }
            });
        }

        @JavascriptInterface
        public String version() {
            try {
                return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            } catch (android.content.pm.PackageManager.NameNotFoundException e) {
                return "";
            }
        }
    }
}
