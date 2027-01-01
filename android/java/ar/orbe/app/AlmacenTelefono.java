package ar.orbe.app;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import java.io.File;
import java.io.IOException;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Los datos van en la carpeta privada de la aplicación, que ninguna otra puede leer. La
 * clave de Mercado Pago va además cifrada con una llave que no sale del teléfono, y
 * afuera de la copia de seguridad de Android.
 */
final class AlmacenTelefono implements Almacen {
    private static final String LLAVE = "orbe-clave";
    private static final String CIFRADO = "AES/GCM/NoPadding";

    private final File datos;
    private final File anterior;
    private final File clave;

    AlmacenTelefono(Context contexto) {
        datos = new File(contexto.getFilesDir(), "datos.json");
        anterior = new File(contexto.getNoBackupFilesDir(), "datos.anterior.json");
        clave = new File(contexto.getNoBackupFilesDir(), "clave");
    }

    @Override
    public synchronized byte[] leer(String nombre) throws IOException {
        if (nombre.equals("datos")) return Archivos.leer(datos);
        if (nombre.equals("datos.anterior")) return Archivos.leer(anterior);
        byte[] b = Archivos.leer(clave);
        if (b == null || b.length < 13) return null;
        try {
            Cipher c = Cipher.getInstance(CIFRADO);
            c.init(Cipher.DECRYPT_MODE, llave(), new GCMParameterSpec(128, b, 0, 12));
            return c.doFinal(b, 12, b.length - 12);
        } catch (GeneralSecurityException e) {
            // El teléfono perdió la llave: hay que cargar la clave de nuevo.
            return null;
        }
    }

    @Override
    public synchronized void guardar(String nombre, byte[] contenido) throws IOException {
        if (nombre.equals("datos")) {
            Archivos.escribir(datos, contenido, anterior);
            return;
        }
        try {
            Cipher c = Cipher.getInstance(CIFRADO);
            c.init(Cipher.ENCRYPT_MODE, llave());
            byte[] cifrado = c.doFinal(contenido);
            byte[] todo = Arrays.copyOf(c.getIV(), 12 + cifrado.length);
            System.arraycopy(cifrado, 0, todo, 12, cifrado.length);
            Archivos.escribir(clave, todo, null);
        } catch (GeneralSecurityException e) {
            throw new IOException(e);
        }
    }

    @Override
    public synchronized void borrar(String nombre) throws IOException {
        if (clave.exists() && !clave.delete()) throw new IOException("No pude borrar");
    }

    private static SecretKey llave() throws GeneralSecurityException, IOException {
        KeyStore llavero = KeyStore.getInstance("AndroidKeyStore");
        llavero.load(null);
        SecretKey hay = (SecretKey) llavero.getKey(LLAVE, null);
        if (hay != null) return hay;
        KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        g.init(new KeyGenParameterSpec.Builder(LLAVE, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());
        return g.generateKey();
    }
}
