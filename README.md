# Arbol de Bry :)

Árbol 3D interactivo creado con Three.js, shaders GLSL personalizados, iluminación de estudio, bloom selectivo, niebla atmosférica, partículas GPU y un libro de deseos donde cualquiera puede dejar regalos directamente bajo el árbol.

## Características
- **Escena 3D interactiva:** orbita, haz zoom y toca los regalos para leer sus deseos.
- **Pulso mágico y atmósferas:** cambia entre *Amatista Real*, *Aurora Astral* y *Eclipse Dorado* desde **Estudio gráfico**.
- **Regalos y libro de deseos:** los regalos agregados se guardan en el navegador del usuario y aparecen al instante bajo el árbol.
- **Optimizado para móviles:** calidad adaptativa automática (resolución escalada, sombras en caché, shaders y partículas optimizados) para mantener una experiencia fluida en teléfonos y computadoras.

## Desarrollo local
```bash
npm install
npm run dev
```

## Compilar para producción
```bash
npm run build
```

Cada push a la rama `main` compila y publica automáticamente el sitio en GitHub Pages.
