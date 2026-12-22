# Pendiente: True PR (Hevy Labs 2026)

Estado a 19-dic-2026: M1 y M2 hechos (y las funciones de M3) en la rama `feat/true-pr-mvp`. Falta M4 (publicación y entrega).
Fecha límite: **16-ene-2027 23:59 PST = 17-ene-2027 08:59 hora de España**. Se juzga tal como se envía.

## 1. Acciones del dueño (no las puede hacer el agente)

- [ ] **Crear la app OAuth** en https://developers.hevy.com/apps
  - Scopes: solo `read-workout` y `read-exercise`.
  - Redirect URIs: `http://localhost:5173/api/auth/callback` y `https://<dominio>/api/auth/callback`.
  - Comprobar en el portal si pide Hevy Pro (las reglas dicen que no durante el concurso; las Developer Terms §4 dicen que sí).
- [ ] Copiar `.env.example` a `.env` y rellenar `HEVY_CLIENT_ID`, `HEVY_CLIENT_SECRET`, `HEVY_REDIRECT_URI`. No subir nunca `.env`.
- [ ] Opcional: poner `HEVY_API_KEY` en `.env` para probar la importación completa con la clave personal.
- [ ] **Probar en local** (`npm run dev`): Connect with Hevy, importación completa, crear 2 gimnasios, dividir el historial y ver los records del T Bar Row.
- [ ] Revisar la rama, fusionar en `main`, hacer push y **poner el repo público** (`github.com/regueiroangel/true-pr`).
- [ ] **Publicar en Cloudflare** siguiendo [DEPLOY.md](DEPLOY.md).
- [ ] Dar nombre y email de contacto para la página de privacidad (`src/views/Privacy.tsx`).
- [ ] Probar con amigos (máximo 10 cuentas antes de la revisión).
- [ ] **Pedir la revisión** desde la página de la app en el portal y marcar **"Include my app in Hevy Labs"**. Hacerlo pronto: sin aprobación, la app solo funciona para 10 cuentas y los jueces usan las suyas.
- [ ] **Enviar el formulario de Hevy Labs**: https://form.typeform.com/to/CEbSAyiA (enlace en vivo, repo, 3 capturas, categoría, instrucciones de prueba, privacidad). Nunca incluir claves, secretos ni tokens.
- [ ] Opcional: difundir la app. Community Choice (1.500 €) cuenta las cuentas conectadas a las 23:59 PST del 19-ene-2027.
- [ ] Decidir el tema iOS (ver sección 4).

## 2. Trabajo del agente (M4)

Hecho el 22-dic-2026: Worker de Cloudflare, cabeceras de seguridad, página de privacidad, aviso antes de conectar, borrado al revocar el acceso, capturas, DEPLOY.md y SUBMISSION.md.

- [ ] Poner el enlace en vivo definitivo en README y SUBMISSION.md tras publicar.
- [ ] Repetir `npm test`, `npm run build` y una búsqueda de secretos antes de la entrega.

## 3. Sin verificar todavía

- [ ] Login OAuth real de principio a fin (solo probado con un Hevy simulado en los tests).
- [ ] Importación completa de una cuenta real a través de la app (solo se probó la lógica de records con el historial real del T Bar Row).
- [ ] Que `POST /api/token` acepte el intercambio sin `redirect_uri` (el ejemplo de los docs no lo envía; si falla, es una línea en `server/auth.ts`).
- [ ] Comportamiento de Hevy al pedir una página posterior a la última (el código lo trata como 404 = fin).
- [ ] Duración real del refresh token (la cookie dura 90 días; Hevy no lo documenta).
- [ ] La fecha exacta del cambio de gimnasio (8-sep): el T Bar Row no tiene sesiones entre el 5-ago y el 22-oct.

## 4. iOS (pendiente de decidir)

¿(a) Añadir el login con Hevy a una app iOS que ya existe, o (b) hacer True PR como app iOS?

Si se hace, faltaría:
- [ ] En el servidor: modo `client=ios` en start/callback, endpoint `redeem` (paquete cifrado con AES-GCM y clave `HANDOFF_KEY`, válido 60 s) y `refresh` con el token en el body.
- [ ] En la app: `ASWebAuthenticationSession` con `callbackURLScheme: "truepr"`, refresh token en el Keychain y llamadas directas a `api.hevyapp.com` con Bearer.
- [ ] Para el concurso: TestFlight con enlace público. Requiere Apple Developer Program (99 €/año) y la revisión beta de Apple (alrededor de un día). Recomendación: presentar la web y dejar iOS para después.

## 5. Límites conocidos del MVP (no bloquean la entrega)

- Una sola máquina por gimnasio y ejercicio.
- Ejercicios de peso corporal, asistidos o de tiempo excluidos de los records.
- Sin modo oscuro.
- Dos pestañas abiertas a la vez pueden pisarse el refresh token (de un solo uso).
- La unidad lbs solo cambia la visualización; Hevy siempre guarda kg.
