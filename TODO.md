# Pendiente: True PR (Hevy Labs 2026)

Estado a 28-dic-2026: la app está terminada y probada con un Hevy simulado en Chromium, Firefox y WebKit (el motor de Safari), en escritorio y móvil. Falta lo que solo puede hacer el dueño, porque pide sus cuentas.
Fecha límite: **16-ene-2027 23:59 PST = 17-ene-2027 08:59 hora de España**. Se juzga tal como se envía.

## 1. Pasos del dueño, en orden

- [ ] Decidir el nombre y el email de contacto de la página de privacidad (`src/views/Privacy.tsx`, líneas 4 y 5). Serán públicos. Si se dejan vacíos, la página enlaza a los issues de GitHub.
- [ ] Comprobar scopes y redirect URIs en Hevy ([DEPLOY.md](DEPLOY.md), paso 1).
- [ ] **Publicar**: `npx wrangler login` y `npm run release`.
- [ ] **Entrar con tu cuenta** en la web publicada. Después, guardar un entreno en Hevy y volver a la pestaña pasados 2 minutos: debe aparecer solo.
- [ ] Quitar "(not published yet)" del README y subir los cambios.
- [ ] **Pedir la revisión, como tarde el 5 de enero**: Hevy dice que tarda 5–7 días. Las respuestas están en [SUBMISSION.md](SUBMISSION.md#app-review-in-the-developer-portal). Sin aprobación solo entran 10 cuentas, y los jueces usan las suyas.
- [ ] Probar con 1 o 2 amigos, con cuentas distintas.
- [ ] Opcional: subir `docs/video/true-pr-demo.mp4` a YouTube como no listado.
- [ ] **Enviar el formulario** con las respuestas de [SUBMISSION.md](SUBMISSION.md).
- [ ] Opcional: difundir la app. Community Choice (1.500 €) cuenta las cuentas conectadas a las 23:59 PST del 19-ene-2027.

El repo ya es público.

## 2. Sin verificar todavía

- [ ] Login OAuth real de principio a fin. Comprobado el 28-dic: Hevy acepta el Client ID y el secret, y con un código falso responde lo mismo con y sin `redirect_uri`. Falta un código de verdad.
- [ ] Qué responde Hevy al pedir una página posterior a la última (el código lo trata como 404 = fin).
- [ ] Duración real del refresh token (la cookie dura 90 días; Hevy no lo documenta).
- [ ] Un iPhone de verdad.
- [ ] Si el CSV que exporta Hevy incluye el gimnasio. Si lo incluye, se podría importar.

## 3. Límites conocidos (no bloquean la entrega)

- El gimnasio que eliges en Hevy no llega por la API. True PR lo deduce por hashtag, rutina o fecha.
- La app no recibe nada con la pestaña cerrada: los entrenos nuevos llegan al abrirla.
- Una sola máquina por gimnasio y ejercicio.
- Ejercicios de peso corporal, asistidos o de tiempo excluidos de los récords.
- La configuración vive en un navegador. Para pasarla a otro: Settings, "Download setup file".

## 4. iOS (después del concurso)

Haría falta un modo de login para apps en el servidor, `ASWebAuthenticationSession` en la app, Apple Developer Program (99 €/año) y la revisión de TestFlight.
