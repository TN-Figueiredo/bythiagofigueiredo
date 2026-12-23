/** SES falso na 3098: `npx tsx e2e/cms-junto/ses.ts`. Imprime uma linha por e-mail recebido (só o assunto). */
import { subirSesFalso } from '../h4-home/ses-falso'

void subirSesFalso(3098).then(({ enviados }) => {
  let vistos = 0
  setInterval(() => { for (; vistos < enviados.length; vistos++) console.log(`EMAIL ${vistos + 1}: ${enviados[vistos]!.subject}`) }, 500)
})
