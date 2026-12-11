# TV 90 — televisão em fluxo contínuo

Aplicação web responsiva para sintonizar os canais do acervo TV 90. O player inclui grade, seleção por número, modos Clássico/Ao Vivo/Kids/Música, volume, mudo, legendas, proporção de imagem, filtro CRT, tela cheia, créditos, controle remoto e transmissão para dispositivos compatíveis.

## Executar localmente

```bash
npm ci
npm run dev -- --host 0.0.0.0
```

Para validar a versão de produção: `npm run build`. Os testes do agendador e do catálogo rodam com `npm test`.

## Programação contínua

Os modos **Clássico** e **Ao Vivo** usam uma grade linear ancorada ao relógio: a ordem e o instante do programa são determinísticos, e o player calcula o ponto de entrada pelo tempo transcorrido. Ao voltar à aba, a sintonia é recalculada; canal e modo também ficam salvos neste navegador. As durações disponíveis no catálogo são respeitadas; para itens sem duração publicada, a grade usa uma janela estimada de 20 minutos.

## Origem dos vídeos

O catálogo e os embeds são fornecidos pelo serviço TV 90 (`tv90.com.br` / YouTube), portanto a reprodução exige conexão à internet e disponibilidade dos serviços de origem. O modo **Site oficial** abre a experiência oficial dentro do shell compatível.
