# Changelog

## [0.5.1](https://github.com/genesluna/ladrilho/compare/v0.5.0...v0.5.1) (2026-12-28)


### Correções

* avisa para recarregar a página quando o jogo é atualizado ([#134](https://github.com/genesluna/ladrilho/issues/134)) ([e311a3c](https://github.com/genesluna/ladrilho/commit/e311a3c24a15ac6b94d80440b40b0917f0f3f259))
* baixa a nitidez da mesa também em aparelho muito lento ([#132](https://github.com/genesluna/ladrilho/issues/132)) ([776493b](https://github.com/genesluna/ladrilho/commit/776493b91b6d8ea0404294983caf6d806eb72990))
* escreve Gnu, o animal, sem confundir com a sigla GNU ([#136](https://github.com/genesluna/ladrilho/issues/136)) ([9ea19fa](https://github.com/genesluna/ladrilho/commit/9ea19fa10e74eff0f4fb182b8de17d2689d1b4ed))
* guarda o motivo do voto quando alguém toca de novo em dica ruim ([#126](https://github.com/genesluna/ladrilho/issues/126)) ([010f5e3](https://github.com/genesluna/ladrilho/commit/010f5e3733490ca56574c44ee8904eaad362dd74))
* guarda o voto na dica mesmo quando a conexão cai ([#133](https://github.com/genesluna/ladrilho/issues/133)) ([e600ca0](https://github.com/genesluna/ladrilho/commit/e600ca0c730ad24201c7c33a5ab02cd4bf369a4c))
* tira a etiqueta com o nome que piscava no canto quando alguém voltava à partida ([#124](https://github.com/genesluna/ladrilho/issues/124)) ([ae9cc17](https://github.com/genesluna/ladrilho/commit/ae9cc171cafafb5f7afd01994ee6d1d72afb2b60))
* troca duas dicas que confundiam a mesa ([#129](https://github.com/genesluna/ladrilho/issues/129)) ([b9e8fa7](https://github.com/genesluna/ladrilho/commit/b9e8fa7ce8d96ff7461ed973798bd2c074cf179d))
* varia o começo das grades, que era sempre igual ([#125](https://github.com/genesluna/ladrilho/issues/125)) ([c7514e0](https://github.com/genesluna/ladrilho/commit/c7514e0c875a19c2a7a4d48bb70fbe7b5a2d2c7f))


### Desempenho

* mostra a tela inicial sem esperar a mesa ([#131](https://github.com/genesluna/ladrilho/issues/131)) ([553ac30](https://github.com/genesluna/ladrilho/commit/553ac30b2cac0ba90e2df09e3903339f7a5c2248))

## [0.5.0](https://github.com/genesluna/ladrilho/compare/v0.4.0...v0.5.0) (2026-12-28)


### Novidades

* abre a partida mais rápido, com a rodada montada enquanto a mesa se prepara ([#115](https://github.com/genesluna/ladrilho/issues/115)) ([01e745e](https://github.com/genesluna/ladrilho/commit/01e745ec16a6f5a6e5201012b101e5223ae42f39))
* monta grades com mais palavras do tema e menos respostas de duas letras ([#113](https://github.com/genesluna/ladrilho/issues/113)) ([80682f3](https://github.com/genesluna/ladrilho/commit/80682f3ca4b7e2dcb06ce4d07886d33ef639e7e5))
* reescreve o servidor em Rust para aumentar o desempenho em até 4 vezes ([#109](https://github.com/genesluna/ladrilho/issues/109)) ([7b429d9](https://github.com/genesluna/ladrilho/commit/7b429d9bff0a1a1ea83e7eb98915454ebb45b94f))


### Correções

* mantém o placar firme enquanto os pontos são contados ([#102](https://github.com/genesluna/ladrilho/issues/102)) ([869c52d](https://github.com/genesluna/ladrilho/commit/869c52d11d7095f6f267ad5d58f916947e88ed2a))
* quem chega a uma mesa sem ninguém conectado vira anfitrião ([#108](https://github.com/genesluna/ladrilho/issues/108)) ([1a2a6fc](https://github.com/genesluna/ladrilho/commit/1a2a6fcb71ceaad43a58509d6f01b0352e55f28c))


### Desempenho

* monta a grade em menos da metade do tempo ([#112](https://github.com/genesluna/ladrilho/issues/112)) ([2160cee](https://github.com/genesluna/ladrilho/commit/2160ceef50135988b274990465430a3793475b54))

## [0.4.0](https://github.com/genesluna/ladrilho/compare/v0.3.0...v0.4.0) (2026-12-27)


### Novidades

* deixa a mesa votar para ver a resposta de uma palavra e opinar sobre as dicas ([#98](https://github.com/genesluna/ladrilho/issues/98)) ([9836998](https://github.com/genesluna/ladrilho/commit/98369987a86bc59432809e263ab0a8799a54a0f9))
* marca a categoria inteira de temas com um toque ([#76](https://github.com/genesluna/ladrilho/issues/76)) ([a56c44a](https://github.com/genesluna/ladrilho/commit/a56c44a3006122b5fd1b8389622e3d2c6b95e25a))
* traz 50 palavras curtas novas para Artes, com 101 dicas ([#75](https://github.com/genesluna/ladrilho/issues/75)) ([77bd4fa](https://github.com/genesluna/ladrilho/commit/77bd4fa939210b0c93c15e9f4d0ecb5f65e3e817))
* traz 50 palavras curtas novas para Brasil, com 100 dicas ([#84](https://github.com/genesluna/ladrilho/issues/84)) ([973fe49](https://github.com/genesluna/ladrilho/commit/973fe495902410c68269fc0a113fcff531696337))
* traz 50 palavras curtas novas para Ciência, com 102 dicas ([#79](https://github.com/genesluna/ladrilho/issues/79)) ([9f5a0fe](https://github.com/genesluna/ladrilho/commit/9f5a0febad6e86a20fbf41f27e61c890c58027ea))
* traz 50 palavras curtas novas para Cinema, com 100 dicas ([#86](https://github.com/genesluna/ladrilho/issues/86)) ([a1f4db4](https://github.com/genesluna/ladrilho/commit/a1f4db4524d257716f3e81e9be13bb80e7e99acb))
* traz 50 palavras curtas novas para Código, com 100 dicas ([#92](https://github.com/genesluna/ladrilho/issues/92)) ([20c60aa](https://github.com/genesluna/ladrilho/commit/20c60aa914a84f7e6feb45c97f9e60e04e27da9e))
* traz 50 palavras curtas novas para Cozinha, com 101 dicas ([#73](https://github.com/genesluna/ladrilho/issues/73)) ([11c7cf1](https://github.com/genesluna/ladrilho/commit/11c7cf1662038d4aa75f4202aacd09ace1505907))
* traz 50 palavras curtas novas para Design, com 100 dicas ([#90](https://github.com/genesluna/ladrilho/issues/90)) ([c197bee](https://github.com/genesluna/ladrilho/commit/c197beeaba9ab01efbae391a97a5aeb7df76a23b))
* traz 50 palavras curtas novas para Esportes, com 100 dicas ([#82](https://github.com/genesluna/ladrilho/issues/82)) ([de40c4b](https://github.com/genesluna/ladrilho/commit/de40c4bc1883814882e3659ded9d95e8ea64a50d))
* traz 50 palavras curtas novas para Filosofia, com 100 dicas ([#85](https://github.com/genesluna/ladrilho/issues/85)) ([ce85bfc](https://github.com/genesluna/ladrilho/commit/ce85bfcebbdc6e7fa8342131779f74013c7a0068))
* traz 50 palavras curtas novas para Geografia, com 100 dicas ([#88](https://github.com/genesluna/ladrilho/issues/88)) ([05868f9](https://github.com/genesluna/ladrilho/commit/05868f94a8e4b89a133f54aeb7a5e2691b67434f))
* traz 50 palavras curtas novas para História do Brasil, com 104 dicas ([#77](https://github.com/genesluna/ladrilho/issues/77)) ([ddc928b](https://github.com/genesluna/ladrilho/commit/ddc928b344716c3bb6b794a5378f8e084e405fd9))
* traz 50 palavras curtas novas para História Geral, com 100 dicas ([#83](https://github.com/genesluna/ladrilho/issues/83)) ([a630a48](https://github.com/genesluna/ladrilho/commit/a630a48cd9ed55621058a76eaeabc03c261d2ac6))
* traz 50 palavras curtas novas para Léxico, com 102 dicas ([#80](https://github.com/genesluna/ladrilho/issues/80)) ([2b489f9](https://github.com/genesluna/ladrilho/commit/2b489f9b7a5b1252d63a0a38f3e25010aed9ec34))
* traz 50 palavras curtas novas para Literatura, com 100 dicas ([#89](https://github.com/genesluna/ladrilho/issues/89)) ([d18a7c9](https://github.com/genesluna/ladrilho/commit/d18a7c938e6f88992ee9d69889d75cbca4d983e8))
* traz 50 palavras curtas novas para Música, com 100 dicas ([#91](https://github.com/genesluna/ladrilho/issues/91)) ([6fdde32](https://github.com/genesluna/ladrilho/commit/6fdde32f01b60731587b3fc80b69c5ec50291f23))
* traz 50 palavras curtas novas para Natureza, com 103 dicas ([#78](https://github.com/genesluna/ladrilho/issues/78)) ([706c1e5](https://github.com/genesluna/ladrilho/commit/706c1e5517604bf05981e56924370f0840e6cf90))
* traz 50 palavras curtas novas para Projetos, com 100 dicas ([#87](https://github.com/genesluna/ladrilho/issues/87)) ([62f7b85](https://github.com/genesluna/ladrilho/commit/62f7b85b070eca388d09f96e88c3654856539b12))
* traz 50 palavras curtas novas para Qualidade, com 100 dicas ([#81](https://github.com/genesluna/ladrilho/issues/81)) ([b113be2](https://github.com/genesluna/ladrilho/commit/b113be20048b0591566c3787fa8ca5a0d7993075))


### Correções

* deixa jogar mesmo com os dados do site bloqueados no navegador ([#93](https://github.com/genesluna/ladrilho/issues/93)) ([ce3ef32](https://github.com/genesluna/ladrilho/commit/ce3ef3287c2face06b91b4365b89ec14cc2b447b))
* descreve Léxico como ele é e leva mais oito dicas para o tema certo ([b429ed4](https://github.com/genesluna/ladrilho/commit/b429ed4af21449770357fdf1ee0ead85892fded6))
* diz o que Léxico tem e leva mais oito dicas para o tema certo ([#96](https://github.com/genesluna/ladrilho/issues/96)) ([b429ed4](https://github.com/genesluna/ladrilho/commit/b429ed4af21449770357fdf1ee0ead85892fded6))
* faz a palavra descansar só para quem já a viu ([#74](https://github.com/genesluna/ladrilho/issues/74)) ([7e4c000](https://github.com/genesluna/ladrilho/commit/7e4c0008b7324883d52856e8bbb7711ca059cf2c))
* leva cada dica para o tema que ela lembra ([#94](https://github.com/genesluna/ladrilho/issues/94)) ([ae67f9f](https://github.com/genesluna/ladrilho/commit/ae67f9f2d039ace611f4be21d2c44a318645b634))
* mostra a descrição dos temas marcados e não dá lugar a quem já está saindo ([#97](https://github.com/genesluna/ladrilho/issues/97)) ([6807e66](https://github.com/genesluna/ladrilho/commit/6807e66833c830ae717ca9c0c24554ab316ffa26))
* só conta como vista a página que chegou a ser enviada ([#95](https://github.com/genesluna/ladrilho/issues/95)) ([0521ed1](https://github.com/genesluna/ladrilho/commit/0521ed1ca3cbadc06b0a231bf569365ac82d61e9))

## [0.3.0](https://github.com/genesluna/ladrilho/compare/v0.2.1...v0.3.0) (2026-12-27)


### Novidades

* deixa escolher quantos temas quiser de novo ([#66](https://github.com/genesluna/ladrilho/issues/66)) ([e45e0db](https://github.com/genesluna/ladrilho/commit/e45e0db906d393bd753aa25b19ac752e3426bdd0))
* faz a palavra que volta trazer uma dica que a mesa ainda não viu ([#64](https://github.com/genesluna/ladrilho/issues/64)) ([2698c37](https://github.com/genesluna/ladrilho/commit/2698c372d49d117c57a8295040100c7ea6a7082d))
* pede ao menos três temas, ou a Mistura, para começar a rodada ([#60](https://github.com/genesluna/ladrilho/issues/60)) ([f123d19](https://github.com/genesluna/ladrilho/commit/f123d19910853995f44fe2a5e682a71330af7271))
* traz 101 dicas curtas e fáceis para o tema Geografia ([#46](https://github.com/genesluna/ladrilho/issues/46)) ([e352485](https://github.com/genesluna/ladrilho/commit/e3524856a2ee2e769b9dfb06c1963e6beb1b219d))
* traz 124 dicas novas para respostas curtas do tema Código ([#52](https://github.com/genesluna/ladrilho/issues/52)) ([830a02c](https://github.com/genesluna/ladrilho/commit/830a02c202eaae5619cf1b0a4d8a8b737a9cc23f))
* traz 141 dicas novas para respostas curtas de Natureza, Ciência e Palavras ([#56](https://github.com/genesluna/ladrilho/issues/56)) ([0d76855](https://github.com/genesluna/ladrilho/commit/0d768551e8737245159fee4f19b0b3598156ea9a))
* traz 158 dicas novas para respostas curtas de QA, Gestão e Design ([#55](https://github.com/genesluna/ladrilho/issues/55)) ([e9621c3](https://github.com/genesluna/ladrilho/commit/e9621c3642e7bc77d4b40e025230b1fe60dcfdb1))
* traz 184 dicas novas para respostas curtas da Mistura ([#53](https://github.com/genesluna/ladrilho/issues/53)) ([77197f6](https://github.com/genesluna/ladrilho/commit/77197f6922a1a3f62c13ef26c27089d0d4bcbf94))
* traz 189 dicas curtas para Código, Qualidade, Projetos e Design ([#63](https://github.com/genesluna/ladrilho/issues/63)) ([b882505](https://github.com/genesluna/ladrilho/commit/b8825056c4fbceba7046220f1a2563223ce357fa))
* traz 202 dicas novas para respostas curtas de Cozinha, Esportes e Música ([#57](https://github.com/genesluna/ladrilho/issues/57)) ([f7820c1](https://github.com/genesluna/ladrilho/commit/f7820c19638fddd846540916d5c879d542b85940))
* traz 218 dicas novas para respostas curtas de Brasil, Geografia e História ([#59](https://github.com/genesluna/ladrilho/issues/59)) ([c7ac42e](https://github.com/genesluna/ladrilho/commit/c7ac42ed06c7adf093f0ed84896faf9bc960e807))
* traz 246 dicas novas para respostas curtas de Cinema, Literatura, Filosofia e Arte ([#58](https://github.com/genesluna/ladrilho/issues/58)) ([cde6823](https://github.com/genesluna/ladrilho/commit/cde68230fb11e0d01085a6c84cfc95689f92cdf2))
* traz 256 dicas novas para respostas de cinco letras da Mistura ([#54](https://github.com/genesluna/ladrilho/issues/54)) ([78d8ad3](https://github.com/genesluna/ladrilho/commit/78d8ad3cccb7cb1f7ec9f961d748f005681cd907))
* traz 49 dicas novas para as palavras que mais voltam ([#42](https://github.com/genesluna/ladrilho/issues/42)) ([7022bda](https://github.com/genesluna/ladrilho/commit/7022bda35808a7bc58cb753ac77d569fad12813a))
* traz 53 dicas curtas e fáceis para o tema Código ([#40](https://github.com/genesluna/ladrilho/issues/40)) ([a18b148](https://github.com/genesluna/ladrilho/commit/a18b148a7c6cb92e2780e28f29a325655409526a))
* traz 77 dicas curtas e fáceis para o tema Filosofia ([#41](https://github.com/genesluna/ladrilho/issues/41)) ([4fe47b4](https://github.com/genesluna/ladrilho/commit/4fe47b456506f45a4e4344f0e4726a5cf997e11b))
* traz 81 dicas curtas e fáceis para o tema Código ([#50](https://github.com/genesluna/ladrilho/issues/50)) ([7ddf3f2](https://github.com/genesluna/ladrilho/commit/7ddf3f264f237ccb5cefcdb2fbee544ddbd5113c))
* traz 89 dicas curtas para os temas História e Geografia ([#43](https://github.com/genesluna/ladrilho/issues/43)) ([afc348d](https://github.com/genesluna/ladrilho/commit/afc348d5b784c8d803725db3f3b77247753f81de))
* traz mais 95 dicas curtas para Código, Qualidade, Projetos e Design ([#67](https://github.com/genesluna/ladrilho/issues/67)) ([6cb7a03](https://github.com/genesluna/ladrilho/commit/6cb7a030bf369c0fbf6a6415001c3d126bf3ad7e))
* traz uma segunda dica para 68 palavras que voltavam sempre iguais ([#69](https://github.com/genesluna/ladrilho/issues/69)) ([d8f3790](https://github.com/genesluna/ladrilho/commit/d8f37907318070070c47a866a69c27520d23ffcd))
* troca 202 dicas repetidas entre temas por ângulos novos ([#68](https://github.com/genesluna/ladrilho/issues/68)) ([eba054a](https://github.com/genesluna/ladrilho/commit/eba054ad615c6e80290692e04d9e83feeca444bc))


### Correções

* corrige 263 dicas com erro, ambiguidade ou sigla sem aviso ([#62](https://github.com/genesluna/ladrilho/issues/62)) ([0fe6382](https://github.com/genesluna/ladrilho/commit/0fe6382f9893fdda9637ffebc457581d7c28fb9d))
* corrige dicas ambíguas e iguala a nota de pares repetidos entre temas ([#36](https://github.com/genesluna/ladrilho/issues/36)) ([44aae07](https://github.com/genesluna/ladrilho/commit/44aae07f2a431dce9181bcb54fc0d049d28779d8))
* faz a primeira linha e a primeira coluna da grade alternarem sempre dica e letra ([#35](https://github.com/genesluna/ladrilho/issues/35)) ([0a01df3](https://github.com/genesluna/ladrilho/commit/0a01df3fe071ed94f713330ada2fa8470bd81efc))
* faz as palavras demorarem mais a voltar para quem joga toda semana ([#39](https://github.com/genesluna/ladrilho/issues/39)) ([0c9f8bc](https://github.com/genesluna/ladrilho/commit/0c9f8bc27a49eff43c992228200d2b376f9bcf00))
* mantém a mesa nítida em aparelhos no modo de economia de energia ([#49](https://github.com/genesluna/ladrilho/issues/49)) ([6cd7f86](https://github.com/genesluna/ladrilho/commit/6cd7f86e7df224ce86104fecd338613942fba949))
* tira ou refaz 136 dicas recentes que ficaram abaixo das antigas ([#65](https://github.com/genesluna/ladrilho/issues/65)) ([8a3a31e](https://github.com/genesluna/ladrilho/commit/8a3a31eb5134f3b0aad33da0a8cec9dc63582f88))
* troca 145 dicas que se repetiam quase iguais entre temas ([#61](https://github.com/genesluna/ladrilho/issues/61)) ([604d96a](https://github.com/genesluna/ladrilho/commit/604d96a23d3d9b07a035170b1e1732a1d0fe0da6))
* troca as dicas fracas, repetidas ou erradas do tema Código ([#51](https://github.com/genesluna/ladrilho/issues/51)) ([d8fc2bf](https://github.com/genesluna/ladrilho/commit/d8fc2bfdd5594d1da816aea76a4cc4f246481e44))


### Desempenho

* abre o jogo mais rápido, baixando menos dados ([#47](https://github.com/genesluna/ladrilho/issues/47)) ([657085d](https://github.com/genesluna/ladrilho/commit/657085d372dccd47637fc6670cafc2e31dbad590))
* monta as grades em cerca de três quartos do tempo ([971edc3](https://github.com/genesluna/ladrilho/commit/971edc3ec21ee913591e3cdc3d48feba510d4e7d))
* monta as grades mais rápido ([#44](https://github.com/genesluna/ladrilho/issues/44)) ([971edc3](https://github.com/genesluna/ladrilho/commit/971edc3ec21ee913591e3cdc3d48feba510d4e7d))
* mostra a mesa 3D mais cedo ao abrir o jogo ([#48](https://github.com/genesluna/ladrilho/issues/48)) ([2e035e6](https://github.com/genesluna/ladrilho/commit/2e035e6e6524b5033a2d6e728e21fd68b4fa9684))

## [0.2.1](https://github.com/genesluna/ladrilho/compare/v0.2.0...v0.2.1) (2026-12-26)


### chore

* leva o Node 26 e a documentação para a main ([#31](https://github.com/genesluna/ladrilho/issues/31)) ([195bdc6](https://github.com/genesluna/ladrilho/commit/195bdc6c5fc9d2c7df0020654e3e021f49584185))

## [0.2.0](https://github.com/genesluna/ladrilho/compare/v0.1.0...v0.2.0) (2026-12-26)


### Novidades

* a mesa decide se vale revelar letras ([cc9bc24](https://github.com/genesluna/ladrilho/commit/cc9bc2462cc8639f70ed38f0dc96da6fb64cc52b))
* até 12 pessoas na mesma mesa ([cc9bc24](https://github.com/genesluna/ladrilho/commit/cc9bc2462cc8639f70ed38f0dc96da6fb64cc52b))
* cenário Ateliê, com Artes, Design e Projetos ([cc9bc24](https://github.com/genesluna/ladrilho/commit/cc9bc2462cc8639f70ed38f0dc96da6fb64cc52b))
* cenário Laboratório, com Ciência, Código e Qualidade ([#16](https://github.com/genesluna/ladrilho/issues/16)) ([d904922](https://github.com/genesluna/ladrilho/commit/d904922b72289401a72b01cf766ca25c774c8065))
* cenário Palco, com Música e Cinema ([#18](https://github.com/genesluna/ladrilho/issues/18)) ([6737488](https://github.com/genesluna/ladrilho/commit/67374887f9991a2e84a111e26bc9cd24421637ed))
* cenários para a mesa, com Praia, Boteco, Revista e Biblioteca ([cc9bc24](https://github.com/genesluna/ladrilho/commit/cc9bc2462cc8639f70ed38f0dc96da6fb64cc52b))
* dá para instalar o jogo no computador e no celular ([cc9bc24](https://github.com/genesluna/ladrilho/commit/cc9bc2462cc8639f70ed38f0dc96da6fb64cc52b))
* reveza melhor as palavras e reforça o banco com 558 respostas curtas ([#17](https://github.com/genesluna/ladrilho/issues/17)) ([4d965f1](https://github.com/genesluna/ladrilho/commit/4d965f1b3dc0f0bd306b4eceb611b540db414fb6))
* títulos com a mesma letra do resto da tela ([cc9bc24](https://github.com/genesluna/ladrilho/commit/cc9bc2462cc8639f70ed38f0dc96da6fb64cc52b))


### Correções

* avisa antes de sair pelo botão de voltar e devolve à mesa quem fechou o jogo ([cc9bc24](https://github.com/genesluna/ladrilho/commit/cc9bc2462cc8639f70ed38f0dc96da6fb64cc52b))
* corrige erros de fato e dicas confusas em todos os temas ([4d965f1](https://github.com/genesluna/ladrilho/commit/4d965f1b3dc0f0bd306b4eceb611b540db414fb6))
* o bicho não para mais dentro do tabuleiro ([cc9bc24](https://github.com/genesluna/ladrilho/commit/cc9bc2462cc8639f70ed38f0dc96da6fb64cc52b))
* o cenário automático passa a sortear, em vez de cair sempre na Madeira ([#21](https://github.com/genesluna/ladrilho/issues/21)) ([cdde279](https://github.com/genesluna/ladrilho/commit/cdde279f8533256e4fe3c365c0a3cbce8bcebfed))
* o gato preto agora é preto ([cc9bc24](https://github.com/genesluna/ladrilho/commit/cc9bc2462cc8639f70ed38f0dc96da6fb64cc52b))
