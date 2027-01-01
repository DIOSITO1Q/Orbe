package ar.orbe.app;

import java.io.IOException;

/** Dónde se guardan las cosas de Orbe en el teléfono. */
interface Almacen {
    /** Devuelve null si no hay nada guardado con ese nombre. */
    byte[] leer(String nombre) throws IOException;

    /** Si algo falla a mitad de camino, queda lo que había antes. */
    void guardar(String nombre, byte[] datos) throws IOException;

    void borrar(String nombre) throws IOException;
}
