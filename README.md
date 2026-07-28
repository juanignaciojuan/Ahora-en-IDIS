<<<<<<< HEAD
TEST BUILD

Realizada entre Abril y Julio del 2025, la visualización interactiva [Ahora en IDIS](https://proyectoidis.org/ahora-en-idis) forma parte del proyecto IDIS, FADU-UBA.
=======
Iniciada entre Abril y Julio del 2025, la visualización interactiva [Ahora en IDIS](https://proyectoidis.org/ahora-en-idis) forma parte del proyecto IDIS, FADU-UBA. Ultimos ajustes: 27/7/2026.

## Backend

Este proyecto ahora usa Node.js + Express para servir los archivos estáticos y proveer endpoints a Google Analytics 4 (Realtime). Se reemplazó el backend en Python.

Endpoints:
- GET `/active_users`
- GET `/active_users_count`
- `/` sirve `static/index.html`

## Requisitos

- Node.js 18 o superior (recomendado LTS)

## Instalación (Windows)

1. Instalar Node.js LTS desde https://nodejs.org
2. En la carpeta del proyecto:

```
npm install
```

## Modo Demo (sin credenciales)

Permite desarrollar sin `credentials.json`. Respuestas de ejemplo realistas.

```
npm run dev
```

o manualmente:

```
set DEMO_MODE=1
set GA4_PROPERTY_ID=393664216
set PORT=8080
npm start
```

## Modo Real (con credenciales)

Opción A: archivo local

```
npm install

dentro de .env.example:
set DEMO_MODE=0
set GA4_PROPERTY_ID=393664216
set GOOGLE_APPLICATION_CREDENTIALS=C:\ruta\a\credentials.json

copy .env.example .env

npm start
```

Opción B: JSON en variable de entorno (útil en Cloud Run con Secret Manager)

```
set DEMO_MODE=0
set GA4_PROPERTY_ID=393664216
set GA_CREDENTIALS_JSON={"type":"service_account","project_id":"...","private_key":"-----BEGIN PRIVATE KEY-----\n...","client_email":"...","token_uri":"https://oauth2.googleapis.com/token"}
npm start
```

Variables opcionales (.env):
- `ALLOWED_ORIGINS`: lista separada por comas para restringir CORS
- `CACHE_TTL_SECONDS`: TTL de caché para respuestas GA (por defecto 5s)

## Despliegue en Cloud Run

Usar `cloudbuild.yaml`. Flags de despliegue optimizan costos:
- `--min-instances=0` (escala a cero)
- `--max-instances=2`
- `--concurrency=80`
- `--cpu=1`, `--memory=256Mi`

Limpieza de imágenes: se mantiene sólo las 3 últimas imágenes en `gcr.io` para bajar costos de almacenamiento.

## Notas

- `server.js` usa caché en memoria (5s) para reducir llamadas a GA y suavizar la UI.
- `helmet` y `compression` agregados para seguridad y performance.
- `credentials.json` está ignorado por Git.
>>>>>>> node
