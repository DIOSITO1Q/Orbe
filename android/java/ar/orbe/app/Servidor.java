package ar.orbe.app;

import java.io.BufferedInputStream;
import java.io.Closeable;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Le sirve la página a la propia aplicación, dentro del teléfono. Escucha solo en
 * 127.0.0.1 y cada dirección lleva un secreto que cambia en cada arranque, para que
 * ninguna otra aplicación pueda pedirle nada. Hacia afuera solo habla con Mercado Pago.
 */
final class Servidor implements Closeable {
    /** Lo que tiene que hacer la pantalla de Android. */
    interface Pantalla {
        void guardarCopia();
    }

    private static final String MERCADO_PAGO = "api.mercadopago.com";
    private static final int MAXIMO = 40 * 1024 * 1024;
    private static final String PERMISOS = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; "
        + "img-src 'self' data:; connect-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

    private final ServerSocket puerta;
    private final String secreto;
    private final Almacen almacen;
    private final Novedades novedades;
    private final Red red;
    private final Pantalla pantalla;
    private final ExecutorService atencion = Executors.newCachedThreadPool();
    private final ExecutorService salidas = Executors.newFixedThreadPool(10);

    Servidor(Almacen almacen, Novedades novedades, Red red, Pantalla pantalla) throws IOException {
        this.almacen = almacen;
        this.novedades = novedades;
        this.red = red;
        this.pantalla = pantalla;
        byte[] azar = new byte[24];
        new SecureRandom().nextBytes(azar);
        StringBuilder t = new StringBuilder();
        for (byte b : azar) t.append(String.format("%02x", b));
        secreto = t.toString();
        puerta = new ServerSocket(0, 50, InetAddress.getByAddress(new byte[] {127, 0, 0, 1}));
        Thread escucha = new Thread(this::escuchar, "orbe");
        escucha.setDaemon(true);
        escucha.start();
    }

    String direccion() {
        return "http://127.0.0.1:" + puerta.getLocalPort() + "/" + secreto + "/";
    }

    @Override
    public void close() throws IOException {
        puerta.close();
        atencion.shutdownNow();
        salidas.shutdownNow();
    }

    private void escuchar() {
        while (!puerta.isClosed()) {
            try {
                Socket s = puerta.accept();
                atencion.execute(() -> atender(s));
            } catch (IOException | RuntimeException e) {
                if (puerta.isClosed()) return;
            }
        }
    }

    private void atender(Socket socket) {
        try (Socket s = socket) {
            s.setSoTimeout(30000);
            InputStream entrada = new BufferedInputStream(s.getInputStream());
            String[] pedido = renglon(entrada).split(" ");
            if (pedido.length != 3) return;
            Map<String, String> cabeceras = new HashMap<>();
            for (String r = renglon(entrada); !r.isEmpty(); r = renglon(entrada)) {
                int i = r.indexOf(':');
                if (i > 0) cabeceras.put(r.substring(0, i).trim().toLowerCase(java.util.Locale.ROOT), r.substring(i + 1).trim());
            }
            OutputStream salida = s.getOutputStream();
            String base = "/" + secreto + "/";
            String camino = pedido[1];
            if (!("127.0.0.1:" + puerta.getLocalPort()).equals(cabeceras.get("host")) || camino.length() < base.length()
                || !MessageDigest.isEqual(camino.substring(0, base.length()).getBytes(StandardCharsets.UTF_8), base.getBytes(StandardCharsets.UTF_8))) {
                contestar(salida, 404, "text/plain", new byte[0]);
                return;
            }
            String largo = cabeceras.get("content-length");
            int n = largo == null ? 0 : Integer.parseInt(largo);
            if (n < 0 || n > MAXIMO) {
                contestar(salida, 413, "text/plain", new byte[0]);
                return;
            }
            byte[] cuerpo = new byte[n];
            for (int leidos = 0, m; leidos < n; leidos += m) {
                m = entrada.read(cuerpo, leidos, n - leidos);
                if (m < 0) return;
            }
            resolver(salida, pedido[0], camino.substring(base.length()), cuerpo);
        } catch (IOException | RuntimeException e) {
            // La página se cerró o el pedido vino mal: no hay a quién contestarle.
        }
    }

    private void resolver(OutputStream salida, String metodo, String que, byte[] cuerpo) throws IOException {
        try {
            if ("GET".equals(metodo) && (que.isEmpty() || "motor.js".equals(que))) {
                contestar(salida, 200, que.isEmpty() ? "text/html" : "text/javascript", novedades.leer(que.isEmpty() ? "index.html" : que));
            } else if (que.startsWith("guardado/")) {
                guardado(salida, metodo, que.substring(9), cuerpo);
            } else if ("POST".equals(metodo) && "pedir".equals(que)) {
                contestar(salida, 200, "application/json", pedir(new JSONArray(texto(cuerpo))).toString().getBytes(StandardCharsets.UTF_8));
            } else if ("POST".equals(metodo) && que.startsWith("aplicacion/")) {
                contestar(salida, 200, "application/json", aplicacion(que.substring(11)).toString().getBytes(StandardCharsets.UTF_8));
            } else {
                contestar(salida, 404, "text/plain", new byte[0]);
            }
        } catch (Exception e) {
            contestar(salida, 500, "application/json", "{\"mensaje\":\"No se pudo. Fijate si tenés internet y probá de nuevo.\"}".getBytes(StandardCharsets.UTF_8));
        }
    }

    private void guardado(OutputStream salida, String metodo, String nombre, byte[] cuerpo) throws IOException {
        if (!nombre.equals("datos") && !nombre.equals("clave") && !(nombre.equals("datos.anterior") && "GET".equals(metodo))) {
            contestar(salida, 404, "text/plain", new byte[0]);
            return;
        }
        byte[] respuesta = new byte[0];
        if ("GET".equals(metodo)) {
            respuesta = almacen.leer(nombre);
            if (respuesta == null) {
                contestar(salida, 404, "text/plain", new byte[0]);
                return;
            }
        } else if ("PUT".equals(metodo)) {
            almacen.guardar(nombre, cuerpo);
        } else if ("DELETE".equals(metodo) && nombre.equals("clave")) {
            almacen.borrar(nombre);
        } else {
            contestar(salida, 405, "text/plain", new byte[0]);
            return;
        }
        contestar(salida, 200, "text/plain", respuesta);
    }

    private JSONObject aplicacion(String que) throws IOException {
        switch (que) {
            case "lista":
                novedades.abrioBien();
                return new JSONObject();
            case "copia":
                pantalla.guardarCopia();
                return new JSONObject();
            case "novedades":
                return novedades.buscar();
            case "actualizar":
                return novedades.actualizar();
            default:
                throw new IOException("No existe");
        }
    }

    /** Varios pedidos a la vez, en el mismo orden. Código 0 significa que no hubo respuesta. */
    private JSONArray pedir(JSONArray pedidos) throws JSONException, IOException {
        List<Future<Red.Respuesta>> enCamino = new ArrayList<>();
        for (int i = 0; i < pedidos.length(); i++) {
            JSONObject p = pedidos.getJSONObject(i);
            String url = p.getString("url");
            URL destino = new URL(url);
            if (!MERCADO_PAGO.equals(destino.getHost()) || destino.getUserInfo() != null) throw new IOException("Destino no permitido");
            Map<String, String> cabeceras = new HashMap<>();
            JSONObject h = p.getJSONObject("cabeceras");
            for (Iterator<String> k = h.keys(); k.hasNext(); ) {
                String nombre = k.next();
                cabeceras.put(nombre, h.getString(nombre));
            }
            byte[] cuerpo = p.isNull("cuerpo") ? null : p.getString("cuerpo").getBytes(StandardCharsets.UTF_8);
            String metodo = p.getString("metodo");
            enCamino.add(salidas.submit(() -> red.pedir(metodo, url, cabeceras, cuerpo)));
        }
        JSONArray respuestas = new JSONArray();
        for (Future<Red.Respuesta> f : enCamino) {
            JSONObject r = new JSONObject().put("codigo", 0).put("texto", "");
            try {
                Red.Respuesta x = f.get();
                r.put("codigo", x.codigo).put("texto", texto(x.cuerpo));
            } catch (Exception e) {
                // Queda en 0.
            }
            respuestas.put(r);
        }
        return respuestas;
    }

    private static String renglon(InputStream entrada) throws IOException {
        StringBuilder t = new StringBuilder();
        for (int c = entrada.read(); c != '\n'; c = entrada.read()) {
            if (c < 0 || t.length() > 16384) throw new IOException("Pedido cortado");
            if (c != '\r') t.append((char) c);
        }
        return t.toString();
    }

    private static String texto(byte[] b) {
        return new String(b, StandardCharsets.UTF_8);
    }

    private static void contestar(OutputStream salida, int codigo, String tipo, byte[] cuerpo) throws IOException {
        String cabeza = "HTTP/1.1 " + codigo + " -\r\nContent-Type: " + tipo + "; charset=utf-8\r\nContent-Length: " + cuerpo.length
            + "\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\nContent-Security-Policy: " + PERMISOS
            + "\r\nConnection: close\r\n\r\n";
        salida.write(cabeza.getBytes(StandardCharsets.UTF_8));
        salida.write(cuerpo);
        salida.flush();
    }
}
