import { FORGOT_STRINGS } from '../../src/app/_auth/strings'

/**
 * "Sem conexão" respondido no próprio endereço do callback: o código não vai a
 * outra rota e a página não carrega script, fonte nem imagem. "Tentar de novo"
 * (href vazio) refaz o mesmo pedido, só no clique. As cores repetem as do tema
 * escuro de globals.css, que aqui não é carregado.
 */
export function callbackSemConexao(area: 'cms' | 'admin'): Response {
  const link = 'display:block;text-align:center;margin-top:16px;color:#F5EFE6'
  const principal =
    'display:block;text-align:center;min-height:44px;line-height:44px;border-radius:8px;background:#D1480F;color:#fff;font-weight:600;text-decoration:none'
  const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex">
<title>Sem conexão</title>
</head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;background:#1A1714;color:#F5EFE6;font-family:system-ui,sans-serif">
<main style="width:100%;max-width:400px;padding:24px;box-sizing:border-box;border-radius:12px;background:#221E1A;border:1px solid #8A7F69">
<h1 style="font-size:22px;font-weight:600;margin:0 0 20px">${FORGOT_STRINGS.errorGeneric}</h1>
<a href="" autofocus style="${principal}">Tentar de novo</a>
<a href="/${area}/forgot" style="${link}">Pedir novo link</a>
<a href="/${area}/login" style="${link}">Voltar para o login</a>
</main>
</body>
</html>`
  return new Response(html, {
    status: 503,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'referrer-policy': 'no-referrer',
    },
  })
}
