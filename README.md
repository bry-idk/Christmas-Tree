# Arbol de Bry :) · Edición Amatista

Árbol 3D estilizado interactivo hecho con Three.js, shaders GLSL personalizados, oclusión ambiental (GTAO), bloom selectivo, niebla volumétrica, partículas GPU y persistencia de regalos en **Supabase** lista para **GitHub Pages**.

## Cómo recibir regalos reales en GitHub Pages (Gratis con Supabase)

### 1. Crear la base de datos gratuita en Supabase
1. Crea una cuenta y un proyecto nuevo gratis en [supabase.com](https://supabase.com).
2. Ve a **SQL Editor → New query**, pega el contenido de [`supabase/schema.sql`](./supabase/schema.sql) y pulsa **Run**.
   - Esto crea la tabla `gifts`, activa **Row Level Security** (cualquiera puede leer y dejar regalos, pero nadie puede borrar ni editar los de otros) y habilita **Realtime** para ver caer los regalos en vivo.
3. Ve a **Project Settings → API** (o **Data API / API Keys**) y copia:
   - **Project URL** (`https://xxxx.supabase.co`)
   - **anon public key**

### 2. Probar en local (opcional)
1. Copia `.env.example` a `.env.local` y pega tus dos valores:
   ```env
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=tu_clave_anon_publica
   ```
2. Ejecuta `npm run dev`.

### 3. Publicar en GitHub Pages
1. Sube esta carpeta a un repositorio de GitHub (rama `main`).
2. En tu repositorio de GitHub, ve a **Settings → Secrets and variables → Actions → Variables** (pestaña **Variables**) y añade:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. Ve a **Settings → Pages** y en **Build and deployment → Source** selecciona **GitHub Actions**.
4. Cada `git push` a `main` compilará automáticamente la app y la publicará con la conexión a Supabase lista.

> **Nota:** Para leer todos los deseos (incluso si dejan más de 14 regalos), usa el botón **Ver deseos** debajo del árbol o revisa la tabla `gifts` directamente desde el panel de Supabase.
