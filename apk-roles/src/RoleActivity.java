package com.laundry.roles;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Message;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.SslErrorHandler;
import android.net.http.SslError;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import java.util.Locale;

/**
 * Dedicated, online-only QR Laundry client. No native credentials, JS bridge,
 * Bluetooth, location, camera, background polling, or broad storage permission.
 * Each Android package has its own WebView data sandbox.
 */
public final class RoleActivity extends Activity {
    private static final String ORIGIN = "https://qr-loundry.donyfar90.workers.dev";
    private static final String HOST = "qr-loundry.donyfar90.workers.dev";
    private static final int PICK_IMAGE = 101;
    private WebView web;
    private ProgressBar progress;
    private LinearLayout error;
    private ValueCallback<Uri[]> picker;
    private boolean seller;
    private String page;
    private int accent;
    private boolean failed;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        String pkg = getPackageName();
        if (!pkg.equals("com.laundry.seller") && !pkg.equals("com.laundry.courier")) {
            finish();
            return;
        }
        seller = pkg.equals("com.laundry.seller");
        page = seller ? "/seller" : "/courier";
        accent = Color.parseColor(seller ? "#087F75" : "#1C56A8");

        getWindow().setStatusBarColor(accent);
        getWindow().setNavigationBarColor(accent);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(accent);
        // Keep the remote UI clear of the status/navigation bars on Android 15+.
        root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
          @Override public WindowInsets onApplyWindowInsets(View view, WindowInsets insets) {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets bars = insets.getInsets(
                    WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                int keyboard = insets.getInsets(WindowInsets.Type.ime()).bottom;
                view.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, keyboard));
                return WindowInsets.CONSUMED;
            }
            view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
          }
        });
        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setMax(100);
        progress.setProgressTintList(android.content.res.ColorStateList.valueOf(accent));
        root.addView(progress, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(3)));

        web = new WebView(this);
        web.setBackgroundColor(Color.WHITE);
        root.addView(web, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        error = createErrorView();
        root.addView(error, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        error.setVisibility(View.GONE);
        setContentView(root);
        root.requestApplyInsets();

        WebView.setWebContentsDebuggingEnabled(false);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        // Needed for scoped content:// photo uploads from the Android system picker.
        settings.setAllowContentAccess(seller);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportMultipleWindows(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        if (Build.VERSION.SDK_INT >= 26) settings.setSafeBrowsingEnabled(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                // Block navigations to other roles, hosts, external apps and local schemes.
                if (request.isForMainFrame() && !allowed(request.getUrl())) {
                    Toast.makeText(RoleActivity.this, "Halaman di luar aplikasi ini tidak dibuka.", Toast.LENGTH_SHORT).show();
                    return true;
                }
                return !request.isForMainFrame() && !trustedOrigin(request.getUrl());
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return !allowed(Uri.parse(url));
            }
            @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                if (!allowed(Uri.parse(url))) {
                    view.stopLoading();
                    fail();
                }
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError err) {
                if (request.isForMainFrame()) fail();
            }
            @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                if (request.isForMainFrame() && response.getStatusCode() >= 400) fail();
            }
            @Override public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError err) {
                // Never bypass TLS certificate errors.
                handler.cancel();
                fail();
            }
            @Override public void onPageFinished(WebView view, String url) {
                if (!failed && allowed(Uri.parse(url))) progress.setVisibility(View.GONE);
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onProgressChanged(WebView view, int value) {
                progress.setProgress(value);
                progress.setVisibility(failed || value >= 100 ? View.GONE : View.VISIBLE);
            }
            @Override public boolean onCreateWindow(WebView w, boolean dialog, boolean gesture, Message result) {
                return false;
            }
            @Override public void onPermissionRequest(android.webkit.PermissionRequest request) {
                request.deny();
            }
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                // Only the seller's trusted role page may use the product photo picker.
                if (!seller || view.getUrl() == null || !allowed(Uri.parse(view.getUrl()))) {
                    callback.onReceiveValue(null);
                    return true;
                }
                if (picker != null) picker.onReceiveValue(null);
                picker = callback;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("image/*");
                intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"image/jpeg", "image/png", "image/webp"});
                intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, false);
                try {
                    startActivityForResult(intent, PICK_IMAGE);
                } catch (Exception ex) {
                    cancelPicker();
                    Toast.makeText(RoleActivity.this, "Pemilih foto tidak tersedia.", Toast.LENGTH_SHORT).show();
                }
                return true;
            }
        });
        // Every launch starts with the intended page. Session persistence remains
        // governed by the server/web login; no passwords are stored by this Activity.
        load();
    }

    private boolean trustedOrigin(Uri uri) {
        return uri != null && "https".equalsIgnoreCase(uri.getScheme()) &&
                HOST.equalsIgnoreCase(uri.getHost()) && uri.getUserInfo() == null &&
                (uri.getPort() == -1 || uri.getPort() == 443);
    }

    private boolean allowed(Uri uri) {
        if (!trustedOrigin(uri)) return false;
        String path = uri.getEncodedPath();
        // Cloudflare Assets redirects the .html entry to its extensionless route.
        return page.equals(path) || (page + ".html").equals(path) || (page + "/").equals(path);
    }

    private int dp(int n) {
        return (int) (n * getResources().getDisplayMetrics().density + 0.5f);
    }

    private LinearLayout createErrorView() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setBackgroundColor(Color.WHITE);
        box.setGravity(Gravity.CENTER);
        box.setPadding(dp(25), dp(24), dp(25), dp(24));
        TextView title = new TextView(this);
        title.setText(seller ? "QR Laundry Agen" : "QR Laundry Kurir");
        title.setTextSize(23);
        title.setTextColor(accent);
        title.setGravity(Gravity.CENTER);
        box.addView(title);
        TextView info = new TextView(this);
        info.setText("Halaman tidak dapat dibuka. Pastikan internet aktif dan coba lagi.");
        info.setTextSize(16);
        info.setTextColor(Color.DKGRAY);
        info.setGravity(Gravity.CENTER);
        info.setPadding(0, dp(12), 0, dp(15));
        box.addView(info);
        Button retry = new Button(this);
        retry.setText("Coba lagi");
        retry.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { load(); }
        });
        box.addView(retry);
        return box;
    }

    private void load() {
        failed = false;
        error.setVisibility(View.GONE);
        web.setVisibility(View.VISIBLE);
        progress.setVisibility(View.VISIBLE);
        web.loadUrl(ORIGIN + page + ".html");
    }
    private void fail() {
        failed = true;
        progress.setVisibility(View.GONE);
        web.setVisibility(View.GONE);
        error.setVisibility(View.VISIBLE);
    }
    private void cancelPicker() {
        if (picker != null) {
            ValueCallback<Uri[]> callback = picker;
            picker = null;
            callback.onReceiveValue(null);
        }
    }
    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != PICK_IMAGE || picker == null) return;
        ValueCallback<Uri[]> callback = picker;
        picker = null;
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        try {
            if (uri != null && "content".equals(uri.getScheme())) {
                String mime = getContentResolver().getType(uri);
                String type = mime == null ? "" : mime.toLowerCase(Locale.ROOT);
                if (type.equals("image/jpeg") || type.equals("image/png") || type.equals("image/webp")) {
                    callback.onReceiveValue(new Uri[]{uri});
                    return;
                }
                Toast.makeText(this, "Gunakan foto JPEG, PNG, atau WebP.", Toast.LENGTH_SHORT).show();
            }
        } catch (Exception ignored) { }
        callback.onReceiveValue(null);
    }

    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() {
        if (!failed && web.canGoBack()) web.goBack();
        else finish();
    }
    @Override protected void onDestroy() {
        cancelPicker();
        if (web != null) {
            web.stopLoading();
            web.destroy();
        }
        super.onDestroy();
    }
}
