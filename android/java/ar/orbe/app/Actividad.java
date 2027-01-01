package ar.orbe.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.ViewGroup;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** La única pantalla: muestra la página de Orbe, que se sirve desde el mismo teléfono. */
public final class Actividad extends Activity {
    private static final String ORIGEN = "https://raw.githubusercontent.com/DIOSITO1Q/Orbe/HEAD/listo/";
    private static final int ELEGIR = 1;
    private static final int GUARDAR = 2;

    private Almacen almacen;
    private Servidor servidor;
    private WebView vista;
    private ValueCallback<Uri[]> alElegir;

    @Override
    protected void onCreate(Bundle guardado) {
        super.onCreate(guardado);
        almacen = new AlmacenTelefono(this);
        // Android no deja usar la red, ni la interna, desde el hilo de la pantalla.
        new Thread(() -> {
            Servidor nuevo = encender();
            runOnUiThread(() -> {
                servidor = nuevo;
                if (isDestroyed()) apagar();
                else if (nuevo == null) avisarQueNoAbre();
                else mostrar();
            });
        }).start();
    }

    private Servidor encender() {
        try {
            Red red = new Red();
            Novedades novedades = new Novedades(this::incluido, new File(getNoBackupFilesDir(), "version"), red, ORIGEN);
            novedades.elegir();
            return new Servidor(almacen, novedades, red, () -> runOnUiThread(this::guardarCopia));
        } catch (IOException | RuntimeException e) {
            return null;
        }
    }

    private void apagar() {
        Servidor viejo = servidor;
        servidor = null;
        if (viejo == null) return;
        new Thread(() -> {
            try {
                viejo.close();
            } catch (IOException e) {
                // Ya estaba cerrado.
            }
        }).start();
    }

    private void avisarQueNoAbre() {
        new AlertDialog.Builder(this).setMessage(R.string.no_abre).setPositiveButton(R.string.cerrar, (d, n) -> finish()).setCancelable(false).show();
    }

    private byte[] incluido(String nombre) throws IOException {
        try (InputStream entrada = getAssets().open(nombre)) {
            return Archivos.leerTodo(entrada, Integer.MAX_VALUE);
        }
    }

    private void mostrar() {
        vista = new WebView(this);
        vista.setBackgroundColor(getColor(R.color.fondo));
        WebSettings s = vista.getSettings();
        s.setJavaScriptEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setGeolocationEnabled(false);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        String direccion = servidor.direccion();
        vista.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest pedido) {
                Uri destino = pedido.getUrl();
                if (destino.toString().startsWith(direccion)) return false;
                if ("https".equals(destino.getScheme()) && pedido.hasGesture()) abrirAfuera(destino);
                return true;
            }

            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail detalle) {
                ((ViewGroup) v.getParent()).removeView(v);
                v.destroy();
                mostrar();
                return true;
            }
        });
        vista.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> respuesta, FileChooserParams parametros) {
                if (alElegir != null) alElegir.onReceiveValue(null);
                alElegir = respuesta;
                return pedir(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), ELEGIR);
            }
        });
        setContentView(vista);
        vista.loadUrl(direccion);
    }

    private void abrirAfuera(Uri destino) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, destino).addCategory(Intent.CATEGORY_BROWSABLE));
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, R.string.sin_navegador, Toast.LENGTH_LONG).show();
        }
    }

    private boolean pedir(Intent que, int codigo) {
        try {
            startActivityForResult(que, codigo);
            return true;
        } catch (ActivityNotFoundException e) {
            alElegir = null;
            return false;
        }
    }

    private void guardarCopia() {
        String nombre = "orbe-copia-" + new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).format(new Date()) + ".json";
        pedir(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE, nombre), GUARDAR);
    }

    @Override
    protected void onActivityResult(int codigo, int resultado, Intent datos) {
        Uri donde = resultado == RESULT_OK && datos != null ? datos.getData() : null;
        if (codigo == ELEGIR && alElegir != null) {
            alElegir.onReceiveValue(donde == null ? null : new Uri[] {donde});
            alElegir = null;
        } else if (codigo == GUARDAR && donde != null) {
            new Thread(() -> {
                int mensaje = R.string.copia_lista;
                try (OutputStream salida = getContentResolver().openOutputStream(donde, "wt")) {
                    byte[] copia = almacen.leer("datos");
                    if (copia == null || salida == null) throw new IOException("Sin datos");
                    salida.write(copia);
                } catch (IOException | RuntimeException e) {
                    mensaje = R.string.copia_fallo;
                }
                int texto = mensaje;
                runOnUiThread(() -> Toast.makeText(this, texto, Toast.LENGTH_LONG).show());
            }).start();
        }
    }

    /** Primero cierra lo que esté abierto en la página; si no hay nada, sale. */
    @Override
    public void onBackPressed() {
        if (vista == null) {
            finish();
            return;
        }
        vista.evaluateJavascript("Boolean(window.orbeAtras && orbeAtras())", hizo -> {
            if (!"true".equals(hizo)) moveTaskToBack(true);
        });
    }

    @Override
    protected void onDestroy() {
        if (vista != null) vista.destroy();
        apagar();
        super.onDestroy();
    }
}
