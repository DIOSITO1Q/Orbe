package ar.orbe.app;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.MessageDigest;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;
import java.util.Collections;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Versiones nuevas desde GitHub. Solo acepta las que están firmadas con la llave de Orbe,
 * que no está en GitHub: aunque alguien entrara al repositorio, no podría cambiar la app.
 */
final class Novedades {
    /** Cambia solo cuando la página nueva necesita algo que esta aplicación no tiene. */
    static final int APLICACION = 1;
    private static final String FICHA = "celular.json";
    private static final String[] ARCHIVOS = {"index.html", "motor.js"};

    /** Los archivos que vinieron con la aplicación. */
    interface Incluidos {
        byte[] leer(String nombre) throws IOException;
    }

    private final Incluidos incluidos;
    private final File carpeta;
    private final File intentos;
    private final Red red;
    private final String origen;
    private boolean usarBajada;

    Novedades(Incluidos incluidos, File carpeta, Red red, String origen) {
        this.incluidos = incluidos;
        this.carpeta = carpeta;
        this.intentos = new File(carpeta, "intentos");
        this.red = red;
        this.origen = origen;
    }

    /**
     * Elige qué versión se abre: la bajada, si es más nueva que la incluida. Si esa falló
     * dos veces seguidas al abrir, la descarta y vuelve a la incluida.
     */
    synchronized void elegir() {
        usarBajada = false;
        try {
            byte[] ficha = Archivos.leer(new File(carpeta, FICHA));
            if (ficha == null) return;
            byte[] antes = Archivos.leer(intentos);
            int fallidos = antes == null ? 0 : antes.length;
            if (fallidos >= 2 || leerFicha(ficha).getInt("version") <= versionIncluida()) {
                for (String n : ARCHIVOS) new File(carpeta, n).delete();
                new File(carpeta, FICHA).delete();
                intentos.delete();
                return;
            }
            Archivos.escribir(intentos, new byte[fallidos + 1], null);
            usarBajada = true;
        } catch (IOException | JSONException e) {
            usarBajada = false;
        }
    }

    /** La página avisa que abrió bien. */
    synchronized void abrioBien() {
        intentos.delete();
    }

    synchronized byte[] leer(String nombre) throws IOException {
        byte[] bajado = usarBajada ? Archivos.leer(new File(carpeta, nombre)) : null;
        return bajado != null ? bajado : incluidos.leer(nombre);
    }

    synchronized int version() throws IOException {
        try {
            return leerFicha(leer(FICHA)).getInt("version");
        } catch (JSONException e) {
            throw new IOException(e);
        }
    }

    private int versionIncluida() throws IOException, JSONException {
        return leerFicha(incluidos.leer(FICHA)).getInt("version");
    }

    /** Qué hay en GitHub: la versión y si hace falta bajar la aplicación de nuevo. */
    JSONObject buscar() throws IOException {
        try {
            JSONObject ficha = leerFicha(bajarFicha());
            return new JSONObject().put("actual", version()).put("nueva", ficha.getInt("version"))
                .put("reinstalar", ficha.getInt("aplicacion") > APLICACION);
        } catch (JSONException e) {
            throw new IOException(e);
        }
    }

    JSONObject actualizar() throws IOException {
        try {
            byte[] bytes = bajarFicha();
            JSONObject ficha = leerFicha(bytes);
            if (ficha.getInt("aplicacion") > APLICACION || ficha.getInt("version") <= version()) throw new IOException("No hay nada para actualizar");
            byte[][] nuevos = new byte[ARCHIVOS.length][];
            for (int i = 0; i < ARCHIVOS.length; i++) {
                nuevos[i] = bajar("celular/" + ARCHIVOS[i]);
                if (!huella(nuevos[i]).equals(ficha.getJSONObject("archivos").getString(ARCHIVOS[i]))) throw new IOException("Llegó incompleta");
            }
            synchronized (this) {
                if (!carpeta.isDirectory() && !carpeta.mkdirs()) throw new IOException("No pude guardar");
                // Sin la ficha, lo bajado no se usa: se borra primero y se escribe al final.
                new File(carpeta, FICHA).delete();
                for (int i = 0; i < ARCHIVOS.length; i++) Archivos.escribir(new File(carpeta, ARCHIVOS[i]), nuevos[i], null);
                Archivos.escribir(new File(carpeta, FICHA), bytes, null);
                intentos.delete();
                elegir();
            }
            return new JSONObject().put("version", version());
        } catch (JSONException e) {
            throw new IOException(e);
        }
    }

    private byte[] bajarFicha() throws IOException {
        byte[] ficha = bajar(FICHA);
        byte[] firma = bajar("celular.firma");
        try {
            PublicKey llave = KeyFactory.getInstance("RSA").generatePublic(new X509EncodedKeySpec(incluidos.leer("llave.der")));
            Signature s = Signature.getInstance("SHA256withRSA");
            s.initVerify(llave);
            s.update(ficha);
            if (!s.verify(firma)) throw new IOException("La firma no coincide");
        } catch (GeneralSecurityException e) {
            throw new IOException(e);
        }
        return ficha;
    }

    private byte[] bajar(String nombre) throws IOException {
        Red.Respuesta r = red.pedir("GET", origen + nombre, Collections.<String, String>emptyMap(), null);
        if (r.codigo != 200) throw new IOException("GitHub contestó " + r.codigo);
        return r.cuerpo;
    }

    private static JSONObject leerFicha(byte[] b) throws JSONException {
        return new JSONObject(new String(b, StandardCharsets.UTF_8));
    }

    private static String huella(byte[] b) throws IOException {
        try {
            StringBuilder t = new StringBuilder();
            for (byte x : MessageDigest.getInstance("SHA-256").digest(b)) t.append(String.format("%02x", x));
            return t.toString();
        } catch (GeneralSecurityException e) {
            throw new IOException(e);
        }
    }
}
