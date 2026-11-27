# Cochera cubierta · Hotel Eleton

Sistema para gestionar la cochera cubierta del hotel: plano de cocheras igual a la planilla de guardia, ingresos y pagos, bloqueos, cocheras de suites presidenciales, lugares de pasillo para el valet en temporada, registro de cambios por usuario y área, planilla PDF y Excel.

## Arquitectura

| Capa | Tecnología | Dónde |
|---|---|---|
| Front | Next.js 16 (App Router) + React 19 + TypeScript | `src/app`, `src/components` |
| Back | Server Actions de Next.js con validación Zod | `src/app/actions` |
| Lógica de negocio | TypeScript puro, con tests (Vitest) | `src/lib/dominio` |
| Acceso a datos | Capa de datos solo de servidor | `src/lib/dal.ts` |
| Base de datos | Supabase (PostgreSQL) con RLS por área | `supabase/migrations` |
| Auth | Supabase Auth con cookies (`@supabase/ssr`) | `src/proxy.ts`, `src/lib/supabase` |

La seguridad tiene dos capas:

1. Cada acción del servidor verifica la sesión, el permiso del área y valida los datos (Zod).
2. La base vuelve a controlar todo con RLS, triggers y una restricción que impide que una cochera tenga dos reservas en las mismas noches.

El registro de cambios lo escribe la base (triggers) y no se puede editar ni borrar.

## Correr en la PC

Requisitos: Node.js 20.9 o superior.

```bash
npm install
cp .env.example .env.local   # en Windows: copy .env.example .env.local
# completar .env.local con los datos de Supabase
npm run dev
```

Abrir http://localhost:3000

### Variables de entorno

| Variable | Dónde se usa |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | navegador y servidor |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | navegador y servidor (`sb_publishable_…`) |
| `SUPABASE_SECRET_KEY` | **solo servidor** (`sb_secret_…`): crear usuarios y cambiar contraseñas |
| `NEXT_PUBLIC_ZONA_HORARIA` | opcional, por defecto `America/Argentina/Cordoba` |
| `CRON_SECRET` | solo servidor: protege la limpieza diaria de fotos |

`.env.local` está en `.gitignore`: la clave secreta nunca se sube a GitHub.

## Base de datos

Usa la misma base de Supabase de la versión anterior. En el SQL Editor de Supabase se corren, en orden (las dos se pueden correr más de una vez sin romper nada):

1. `supabase/migrations/20261126000000_cochera.sql`: tablas, permisos por área y registro de cambios.
2. `supabase/migrations/20261127000000_pasillos_notas_fotos.sql`: autos en pasillos, notas y fotos (con su espacio privado de archivos).

## Pasillos, notas y fotos

- **Pasillos** (central y 1 a 4): no tienen cantidad fija. Se toca un punto del pasillo, aparece "+ Agregar auto" y se carga el ingreso. El lugar se numera solo (PC-1, P1-2…) y desaparece cuando el auto sale. Los autos se arrastran para acomodarlos (en celular, manteniendo apretado). Cualquier usuario con área puede cargar autos en un pasillo con la tarifa normal.
- **Notas**: varias por auto, con quién y cuándo (lo pone la base). Cada uno corrige o borra las suyas en los primeros 10 minutos; Administración borra cualquiera. Punto amarillo en el plano cuando el auto tiene notas.
- **Fotos**: hasta 5 por auto, se achican en el navegador antes de subirse y son privadas. Quien la sube la puede borrar en los primeros 5 minutos; después, solo Administración. Se borran solas 30 días después de la salida (`/api/limpieza`, programada en `vercel.json`; necesita `CRON_SECRET` y `SUPABASE_SECRET_KEY`).

## Scripts

```bash
npm run dev        # desarrollo
npm run build      # compilar para producción
npm start          # correr lo compilado
npm test           # tests de la lógica de negocio
npm run lint       # ESLint
npm run typecheck  # TypeScript
```

## Publicar (Vercel)

1. Importar el repositorio en vercel.com.
2. Cargar las variables de entorno de arriba (la secreta, sin `NEXT_PUBLIC_`).
3. Deploy. En Supabase → Authentication → URL Configuration, poner la URL de Vercel como Site URL.

## Estructura

```
src/
  app/
    (app)/            páginas con sesión: plano, reservas, cambios, configuración
    actions/          back: auth, reservas, config, usuarios
    login/            ingreso
  components/         interfaz (plano, ficha de reserva, configuración)
  lib/
    dominio/          reglas de negocio + tests
    supabase/         clientes (navegador, servidor, admin)
    dal.ts            lectura de datos (solo servidor)
    acciones.ts       autorización y mensajes de error
    esquemas.ts       validaciones Zod
    planilla.ts       PDF de la planilla de guardia
    excel.ts          exportar / importar Excel
  proxy.ts            refresco de sesión y redirección a /login
supabase/migrations/  esquema de la base
```
