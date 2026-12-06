package ma.asperges360.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;
import android.text.InputType;
import android.view.Menu;
import android.view.MenuItem;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.Toast;

/**
 * Coque Android d'ASPERGES 360 : une WebView plein écran vers le serveur de l'exploitation.
 * L'adresse du serveur est demandée au premier lancement (menu ⋮ → « Changer le serveur » pour la modifier).
 * Les données restent sur le serveur : l'application n'en stocke aucune.
 */
public class MainActivity extends Activity {
    private static final int FILE_REQ = 1001;
    private static final int MENU_RELOAD = 1, MENU_SERVER = 2;
    private WebView web;
    private ValueCallback<Uri[]> fileCallback;
    private SharedPreferences prefs;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        prefs = getSharedPreferences("a360", MODE_PRIVATE);
        web = new WebView(this);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);          // le jeton de connexion est gardé dans le stockage local
        s.setAllowFileAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                String base = prefs.getString("server", "");
                if (!base.isEmpty() && r.getUrl().toString().startsWith(base)) return false;
                startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl())); // liens externes → navigateur
                return true;
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) {
                    v.loadData("<meta name=viewport content='width=device-width'><body style='font-family:sans-serif;padding:24px'>"
                            + "<h3>Serveur injoignable</h3><p>Vérifiez la connexion Internet et l'adresse du serveur "
                            + "(menu ⋮ → « Changer le serveur »).</p></body>", "text/html", "utf-8");
                }
            }
        });

        // Sélecteur de fichiers : nécessaire pour importer les KML / KMZ / Excel
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = cb;
                try {
                    startActivityForResult(p.createIntent(), FILE_REQ);
                } catch (Exception e) {
                    fileCallback = null;
                    return false;
                }
                return true;
            }
        });

        if (prefs.getString("server", "").isEmpty()) askServer(); else web.loadUrl(prefs.getString("server", ""));
    }

    private void askServer() {
        final EditText in = new EditText(this);
        in.setInputType(InputType.TYPE_TEXT_VARIATION_URI);
        in.setHint("https://asperges.exemple.com  ou  http://1.2.3.4:8000");
        in.setText(prefs.getString("server", ""));
        new AlertDialog.Builder(this)
                .setTitle("Adresse du serveur Asperges 360")
                .setView(in)
                .setCancelable(!prefs.getString("server", "").isEmpty())
                .setPositiveButton("Enregistrer", (d, w) -> {
                    String u = in.getText().toString().trim();
                    if (!u.startsWith("http://") && !u.startsWith("https://")) u = "https://" + u;
                    if (u.length() < 10) {
                        Toast.makeText(this, "Adresse invalide", Toast.LENGTH_SHORT).show();
                        askServer();
                        return;
                    }
                    prefs.edit().putString("server", u).apply();
                    web.loadUrl(u);
                })
                .show();
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        if (req == FILE_REQ && fileCallback != null) {
            fileCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, data));
            fileCallback = null;
        }
        super.onActivityResult(req, res, data);
    }

    @Override
    public boolean onCreateOptionsMenu(Menu m) {
        m.add(0, MENU_RELOAD, 0, "Actualiser");
        m.add(0, MENU_SERVER, 1, "Changer le serveur");
        return true;
    }

    @Override
    public boolean onOptionsItemSelected(MenuItem i) {
        if (i.getItemId() == MENU_RELOAD) web.reload();
        else if (i.getItemId() == MENU_SERVER) askServer();
        return true;
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack(); else super.onBackPressed();
    }
}
