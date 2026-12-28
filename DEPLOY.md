# Publicar True PR en https://truepr.regueiroangel.tech

Los comandos se escriben en una terminal, dentro de la carpeta del proyecto.

## 1. Comprobar la app en Hevy

En https://developers.hevy.com/apps, tu app debe tener:

- scopes: solo `read-workout` y `read-exercise`;
- estas dos "Redirect URIs", escritas exactamente así:
  - `https://truepr.regueiroangel.tech/api/auth/callback`
  - `http://localhost:5173/api/auth/callback`

El Client ID y el Client secret ya están en `.env`, y Hevy los acepta (comprobado el 28-dic-2026). Si creas un secret nuevo, cámbialo ahí. No los escribas en otro archivo ni en un chat.

## 2. Publicar

```sh
npx wrangler login      # abre el navegador; entra en tu cuenta de Cloudflare
npm run release
```

`npm run release` pasa los tests, compila, sube la web junto con las dos claves de `.env`, crea el dominio y comprueba el resultado. Si algo falla antes de subir, no publica nada.

Si falla porque `truepr` ya existe en el DNS de tu dominio, borra ese registro en Cloudflare y repite.

## 3. Comprobar con tu cuenta

1. Abre https://truepr.regueiroangel.tech y pulsa "Connect with Hevy".
2. Acepta. Deben aparecer tus entrenos.
3. Recarga la página pasada una hora: debe seguir conectada (así se prueba la renovación de la sesión).

En el panel de Cloudflare, deja **Web Analytics desactivado**: la página de privacidad dice que no hay analítica.

## 4. Después

```sh
npm run release    # publicar un cambio
npm run smoke      # comprobar la web publicada, sin publicar nada
```

Para volver a la versión anterior: `npx wrangler rollback`.
