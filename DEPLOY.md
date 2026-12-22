# Publicar True PR en https://truepr.regueiroangel.tech

Los comandos se escriben en una terminal, dentro de la carpeta del proyecto.

## 1. Crear la app en Hevy

1. Entra en https://developers.hevy.com/apps y crea una app.
2. Marca solo `read-workout` y `read-exercise`.
3. En "Redirect URIs" pon estas dos:
   - `https://truepr.regueiroangel.tech/api/auth/callback`
   - `http://localhost:5173/api/auth/callback`
4. Guarda el **Client ID** y el **Client secret**. El secret solo se muestra una vez.

## 2. Publicar la web

```sh
npm install
npx wrangler login      # abre el navegador; entra en tu cuenta de Cloudflare
npm run deploy          # sube la web y crea truepr.regueiroangel.tech
```

Si falla porque `truepr` ya existe en el DNS de tu dominio, borra ese registro en Cloudflare y repite.

## 3. Poner las claves

```sh
npx wrangler secret put HEVY_CLIENT_ID        # pega el Client ID y pulsa Enter
npx wrangler secret put HEVY_CLIENT_SECRET    # pega el secret y pulsa Enter
```

No las escribas en ningún archivo del proyecto ni en un chat.

## 4. Comprobar

1. Abre https://truepr.regueiroangel.tech.
2. Pulsa "Connect with Hevy" y acepta.
3. Deben aparecer tus entrenos.
4. Abre https://truepr.regueiroangel.tech/#/privacy.

En el panel de Cloudflare, deja **Web Analytics desactivado**: la página de privacidad dice que no hay analítica.

## 5. Actualizar después de un cambio

```sh
npm run deploy
```
