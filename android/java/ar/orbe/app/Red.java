package ar.orbe.app;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Map;

/** Pedidos a internet. */
class Red {
    static final class Respuesta {
        final int codigo;
        final byte[] cuerpo;

        Respuesta(int codigo, byte[] cuerpo) {
            this.codigo = codigo;
            this.cuerpo = cuerpo;
        }
    }

    private static final int MAXIMO = 40 * 1024 * 1024;

    Respuesta pedir(String metodo, String direccion, Map<String, String> cabeceras, byte[] cuerpo) throws IOException {
        URL url = new URL(direccion);
        String casa = url.getHost();
        for (int vueltas = 0; vueltas < 5; vueltas++) {
            if (!"https".equals(url.getProtocol())) throw new IOException("Solo por conexión segura");
            HttpURLConnection c = (HttpURLConnection) url.openConnection();
            try {
                c.setRequestMethod(metodo);
                c.setConnectTimeout(20000);
                c.setReadTimeout(60000);
                c.setUseCaches(false);
                c.setInstanceFollowRedirects(false);
                c.setRequestProperty("User-Agent", "Orbe");
                // Si la respuesta manda a otro sitio, la clave no va.
                if (url.getHost().equals(casa)) {
                    for (Map.Entry<String, String> h : cabeceras.entrySet()) c.setRequestProperty(h.getKey(), h.getValue());
                }
                if (cuerpo != null) {
                    c.setDoOutput(true);
                    try (OutputStream s = c.getOutputStream()) {
                        s.write(cuerpo);
                    }
                }
                int codigo = c.getResponseCode();
                String otra = c.getHeaderField("Location");
                if (codigo >= 300 && codigo < 400 && codigo != 304 && otra != null && "GET".equals(metodo)) {
                    url = new URL(url, otra);
                    continue;
                }
                InputStream entrada = codigo >= 400 ? c.getErrorStream() : c.getInputStream();
                if (entrada == null) return new Respuesta(codigo, new byte[0]);
                try (InputStream e = entrada) {
                    return new Respuesta(codigo, Archivos.leerTodo(e, MAXIMO));
                }
            } finally {
                c.disconnect();
            }
        }
        throw new IOException("Demasiadas vueltas");
    }
}
