# Leilão · Minecraft Guerra 2026

Site do leilão das facções. Três telas:

| Endereço | Pra quem | O que faz |
| --- | --- | --- |
| `/` | Todo mundo (celular) | Acompanha o leilão ao vivo: jogador em leilão, maior lance, mesas, fila e histórico. |
| `/mesa` | Os 4 líderes | Entram com o PIN e dão lances (+1, +5, +10 ou valor livre). |
| `/admin` | O condutor | Cadastra jogadores, fotos e líderes, abre e fecha cada jogador, corrige qualquer coisa. |

A tela atualiza sozinha a cada segundo.

## Regras que o site aplica

- Cada líder começa com **100 pontos** e compra **3 jogadores**.
- O líder sempre guarda **10 pontos por vaga** que ainda vai faltar depois da compra.
- **Cabeças de chave vão primeiro** (ordem sorteada), **no máximo 1 por time**.
- Quando o último cabeça de chave é vendido, o time sem nenhum ganha **metade da média** do que os outros pagaram, arredondada pra cima.
- Os outros jogadores vão em ordem sorteada.
- Quando só um time ainda tem vaga, ele leva quem sobrou por **1 ponto** cada.
- O condutor fecha cada jogador no botão **Vendido**.

Tudo isso pode ser ajustado no painel, na aba **Ajustes**.

## Como colocar no ar (Vercel)

1. **Importe o repositório** na Vercel: *Add New → Project*, escolha este repositório e clique em *Deploy*. A primeira vez pode dar aviso de banco: é normal, os próximos passos resolvem.
2. **Conecte o banco (Upstash Redis):** no projeto, aba *Storage* → *Create Database* → *Upstash* (Redis) → plano grátis → conecte ao projeto. A Vercel cria as variáveis sozinha.
3. **Conecte o Blob (fotos):** aba *Storage* → *Create* → *Blob* → conecte ao projeto. Cria a `BLOB_READ_WRITE_TOKEN`.
4. **Crie duas variáveis** em *Settings → Environment Variables*:
   - `ADMIN_PASSWORD`: a senha do painel do condutor.
   - `SESSION_SECRET`: qualquer texto longo e aleatório.
5. **Faça um novo deploy** (*Deployments → ⋯ → Redeploy*) pra ele pegar as variáveis.

Se o painel mostrar o aviso "O banco não está conectado", o passo 2 não pegou.

## Antes do leilão

1. Entre em `/admin` com a senha.
2. **Jogadores:** use "Carregar lista da Guerra 2026" ou cadastre na mão. Ajuste classes, marque os cabeças de chave e envie as fotos. Os líderes **não** entram nessa lista.
3. **Líderes:** cadastre os 4 com nome, foto e um PIN de 4 a 8 números. Mande o PIN pra cada um no privado.
4. **Ajustes:** clique em "Gerar backup" e guarde o texto.
5. Na aba **Leilão**, clique em "Iniciar leilão".

## Durante o leilão

- **Abrir próximo** coloca o próximo jogador da fila em leilão.
- **Vendido** entrega o jogador pro maior lance.
- **Remover último lance** apaga um lance dado por engano.
- **Pausar lances** trava os botões dos líderes.
- **Pular** manda o jogador pro fim da fila; **Fechar sem vender** devolve ele pro começo.
- **Atribuir na mão** serve pra moeda ou correção. Com "ignorar regras" dá pra passar por cima de vaga e reserva.
- **Desfazer última ação** volta pra antes da última venda ou mudança.
- Na aba **Times** dá pra ajustar pontos e tirar um jogador de uma mesa (os pontos voltam e ele volta pro começo da fila).

## Rodar no computador

```bash
npm install
npm run dev
```

Sem as variáveis do Redis, o site usa a memória do computador (nada fica salvo). A senha do painel em modo de desenvolvimento é `admin`.
