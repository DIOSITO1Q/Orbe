package ar.orbe.app;

import java.io.File;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.file.Files;
import java.util.Map;

/** Corre en una computadora lo mismo que corre en el teléfono, salvo la pantalla de Android. */
public final class Escritorio {
    public static void main(String[] a) throws Exception {
        File datos = new File(a[0]);
        File incluidos = new File(a[1]);
        String afuera = a[2];
        Almacen almacen = new Almacen() {
            private File archivo(String n) { return new File(datos, n); }
            @Override public byte[] leer(String n) throws IOException { return Archivos.leer(archivo(n)); }
            @Override public void guardar(String n, byte[] b) throws IOException { Archivos.escribir(archivo(n), b, n.equals("datos") ? archivo("datos.anterior") : null); }
            @Override public void borrar(String n) { archivo(n).delete(); }
        };
        // Mercado Pago y GitHub simulados, en esta misma computadora.
        Red red = new Red() {
            @Override Respuesta pedir(String metodo, String direccion, Map<String, String> cabeceras, byte[] cuerpo) throws IOException {
                URL real = new URL(direccion);
                HttpURLConnection c = (HttpURLConnection) new URL(afuera + "/" + real.getHost() + real.getFile()).openConnection();
                c.setRequestMethod(metodo);
                for (Map.Entry<String, String> h : cabeceras.entrySet()) c.setRequestProperty(h.getKey(), h.getValue());
                if (cuerpo != null) {
                    c.setDoOutput(true);
                    c.getOutputStream().write(cuerpo);
                }
                int codigo = c.getResponseCode();
                return new Respuesta(codigo, Archivos.leerTodo(codigo >= 400 ? c.getErrorStream() : c.getInputStream(), 1 << 26));
            }
        };
        Novedades novedades = new Novedades(n -> Files.readAllBytes(new File(incluidos, n).toPath()), new File(datos, "version"), red, "https://github.prueba/listo/");
        novedades.elegir();
        Servidor s = new Servidor(almacen, novedades, red, () -> System.out.println("copia"));
        System.out.println(s.direccion());
        System.in.read();
        s.close();
        System.exit(0);
    }
}
