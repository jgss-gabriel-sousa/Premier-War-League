# Premier War League

Site estático para acompanhamento do ranking, estatísticas, evolução e histórico de partidas de **War** da Premier War League.

## Funcionalidades

- **Classificação Geral** com filtro por Temporada (Ano) e **ordenação clicável** por qualquer coluna da tabela.
- **Forma Recente** (últimas 5 partidas: Vitória, Pódio ou Derrota) direto na tabela.
- **Gráfico de Evolução do Elo** em SVG interativo, permitindo filtrar jogadores.
- **Perfil Detalhado do Jogador** com carrossel de fotos, rating Elo (atual, pico e estreia), gráfico de evolução individual, posição média, cor mais usada, tempo na liderança, confronto direto (*Head-to-Head*) e histórico clicável de partidas.
- **Zero dependências externas** (HTML5 `<dialog>`, ES Modules nativos, CSS moderno e SVG puro).

## Regras de Pontuação (Sistema Elo)

O ranking é ordenado pelo **Rating Elo** de cada jogador (referência inicial `1000`, fator `K = 60`, escala `400`, curva exponencial `α = 1,5` soma zero):

- **Curva exponencial soma zero (`α = 1,5`):** valoriza mais o 1º lugar do que diferenças nas posições inferiores, mantendo soma zero e equivalência ao Elo 1v1 clássico em partidas de 2 equipes. Em equipes (`Duplas` / `Trios`), usa-se a **média pré-partida** dos integrantes.
- **Elo inicial (estreia):** definido pelo desempenho na 1ª partida frente à média pré-partida dos oponentes:
  $$\text{Elo}_{\text{inicial}} = \overline{\text{Elo}}_{\text{oponentes}} + K \cdot (S - 0{,}5)$$
- **Atualização (partidas seguintes):**
  $$\Delta\text{Elo} = K \cdot (S - E)$$
- **Classificação:** todos os jogadores entram diretamente no ranking desde a estreia (sem mínimo de partidas e sem `*`). Nas **temporadas anuais**, o Elo reinicia de forma independente a cada ano.
- **Critérios de desempate:** Elo arredondado → Vitórias → Pódios → Número de Partidas → Nome.

## Como adicionar uma nova partida

1. (Opcional) Salve a foto do tabuleiro em `data/img/matches/<nome-arquivo>.webp`.
2. Adicione a nova partida ao array `matches` em `data/matches.js`:

```js
{
    date: "2026-11-24", // Formato ISO YYYY-MM-DD
    img: "24-11-2026",  // Nome do arquivo .webp sem extensão (ou null se não houver foto)
    victory: "Dominar 24 Territórios",
    location: "Casa de Bilu",
    ranking: [
        {
            players: [{ name: "Coxinha", color: "Pretas" }],
            territories: 24,
            troops: 45,
            winner: true,
        },
        {
            players: [{ name: "Bilu", color: "Amarelas" }],
            territories: 10,
            troops: 18,
        },
    ],
}
```

3. Se um novo jogador tiver foto de perfil, salve o arquivo `.webp` em `data/img/players/` e registre-o em `PLAYER_PHOTOS` no arquivo `data/players.js`.

## Validação e Desenvolvimento Local

Para rodar localmente, sirva a pasta raiz com qualquer servidor HTTP estático (ex.: extensão Live Server do VS Code, `npx serve .` ou `python -m http.server`).

Para validar os dados, imagens e regras de pontuação com Node.js 20+:

```bash
node scripts/validate.mjs
```

O mesmo script é executado automaticamente no GitHub Actions antes de cada deploy para o GitHub Pages.
