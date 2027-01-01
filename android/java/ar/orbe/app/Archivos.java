package ar.orbe.app;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;

/** Lo básico para leer y escribir archivos enteros sin dejarlos a medias. */
final class Archivos {
    private Archivos() {}

    static byte[] leerTodo(InputStream entrada, int maximo) throws IOException {
        ByteArrayOutputStream salida = new ByteArrayOutputStream();
        byte[] tramo = new byte[16384];
        int n;
        while ((n = entrada.read(tramo)) > 0) {
            if (salida.size() + n > maximo) throw new IOException("Demasiado grande");
            salida.write(tramo, 0, n);
        }
        return salida.toByteArray();
    }

    static byte[] leer(File archivo) throws IOException {
        if (!archivo.isFile()) return null;
        try (InputStream entrada = new FileInputStream(archivo)) {
            return leerTodo(entrada, Integer.MAX_VALUE);
        }
    }

    /** Escribe al costado y después reemplaza. Con `anterior`, conserva ahí lo que había. */
    static void escribir(File archivo, byte[] datos, File anterior) throws IOException {
        File nuevo = new File(archivo.getPath() + ".nuevo");
        try (FileOutputStream salida = new FileOutputStream(nuevo)) {
            salida.write(datos);
            salida.getFD().sync();
        }
        if (anterior != null && archivo.isFile() && !archivo.renameTo(anterior)) throw new IOException("No pude guardar");
        if (!nuevo.renameTo(archivo)) throw new IOException("No pude guardar");
    }
}
