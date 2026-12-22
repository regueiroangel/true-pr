# Pendiente: True PR (Hevy Labs 2026)

Estado a 22-dic-2026: la app está terminada. Falta publicarla, probarla con una cuenta real y enviarla.
Fecha límite: **16-ene-2027 23:59 PST = 17-ene-2027 08:59 hora de España**. Se juzga tal como se envía.

## 1. Pasos del dueño, en orden

- [ ] **Probar en local con tu cuenta** (`npm run dev`, http://localhost:5173): Connect with Hevy, responder a la pregunta del gimnasio, abrir un ejercicio. Después, guardar un entreno en Hevy y volver a la pestaña: debe aparecer solo.
- [ ] Dar nombre y email de contacto para la página de privacidad (`src/views/Privacy.tsx`, líneas 4 y 5). Serán públicos. Si se dejan vacíos, la página enlaza a los issues de GitHub.
- [ ] En https://developers.hevy.com/apps, comprobar:
  - scopes: solo `read-workout` y `read-exercise`;
  - redirect URI de producción: `https://truepr.regueiroangel.tech/api/auth/callback`;
  - que la descripción diga lo que hace la app (sirve el texto de SUBMISSION.md).
- [ ] **Publicar en Cloudflare** siguiendo [DEPLOY.md](DEPLOY.md). La sesión de wrangler ha caducado: hace falta `npx wrangler login`.
- [ ] **Hacer público el repo.** La app enlaza a él y la página de Labs lo pide.
- [ ] **Pedir la revisión** en la página de la app y marcar **"Include my app in Hevy Labs"**. Cuanto antes: sin aprobación solo entran 10 cuentas, y los jueces usan las suyas.
- [ ] Probar con 1 o 2 amigos, con cuentas distintas.
- [ ] Opcional: subir `docs/video/true-pr-demo.mp4` a YouTube como no listado.
- [ ] **Enviar el formulario** con las respuestas de [SUBMISSION.md](SUBMISSION.md).
- [ ] Opcional: difundir la app. Community Choice (1.500 €) cuenta las cuentas conectadas a las 23:59 PST del 19-ene-2027.

## 2. Sin verificar todavía

Todo esto solo se ha probado con un Hevy simulado:

- [ ] Login OAuth real de principio a fin.
- [ ] Que `POST /api/token` acepte el intercambio sin `redirect_uri` (el ejemplo de los docs no lo envía; si falla, es una línea en `server/auth.ts`).
- [ ] Qué responde Hevy al pedir una página posterior a la última (el código lo trata como 404 = fin).
- [ ] Duración real del refresh token (la cookie dura 90 días; Hevy no lo documenta).
- [ ] Safari y Firefox.
- [ ] Si el CSV que exporta Hevy incluye el gimnasio. Si lo incluye, se podría importar.

## 3. Límites conocidos (no bloquean la entrega)

- El gimnasio que eliges en Hevy no llega por la API. True PR lo deduce por hashtag, rutina o fecha.
- La app no recibe nada con la pestaña cerrada: los entrenos nuevos llegan al abrirla.
- Una sola máquina por gimnasio y ejercicio.
- Ejercicios de peso corporal, asistidos o de tiempo excluidos de los récords.
- La configuración vive en un navegador. Para pasarla a otro: Settings, "Download setup file".

## 4. iOS (después del concurso)

Haría falta un modo de login para apps en el servidor, `ASWebAuthenticationSession` en la app, Apple Developer Program (99 €/año) y la revisión de TestFlight.
