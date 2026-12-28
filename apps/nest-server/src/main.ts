/**
 * O servidor antigo, em NestJS.
 * @deprecated O jogo usa o `apps/server-rust`. Regra, mensagem ou tabela nova entra lá, e não aqui.
 */
import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { THEMES } from '@ladrilho/shared';
import { Controller, Get, Header, Inject, Logger, Module, Param, Query } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { WsAdapter } from '@nestjs/platform-ws';
import { GameGateway, parseMessage } from './game/game.gateway.ts';
import { RoomsService } from './game/rooms.service.ts';
import { connect, DB } from './db/db.ts';
import { WordsService } from './words/words.service.ts';

@Controller()
class HealthController {
  @Get('health')
  health() {
    return { ok: true };
  }
}

@Controller('api/ranking')
class RankingController {
  constructor(@Inject(WordsService) private readonly words: WordsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  ranking(@Query('tema') theme?: string) {
    return this.words.ranking(
      THEMES.some((t) => t.id === theme && t.id !== 'mistura') ? theme : undefined,
    );
  }
}

@Controller('api/mesa')
class InvitationController {
  constructor(@Inject(RoomsService) private readonly rooms: RoomsService) {}

  @Get(':code')
  @Header('Cache-Control', 'no-store')
  show(@Param('code') code: string) {
    return { table: this.rooms.invitation(code) };
  }
}

@Module({
  controllers: [HealthController, RankingController, InvitationController],
  providers: [{ provide: DB, useFactory: connect }, WordsService, RoomsService, GameGateway],
})
class AppModule {}

const app = await NestFactory.create<NestExpressApplication>(AppModule, {
  logger: ['error', 'warn', 'log'],
});
const ws = new WsAdapter(app);
ws.setMessageParser(parseMessage as Parameters<WsAdapter['setMessageParser']>[0]);
app.useWebSocketAdapter(ws);

// Em produção, o mesmo processo entrega o front compilado.
const web =
  process.env.WEB_DIST ?? resolve(dirname(fileURLToPath(import.meta.url)), '../../web/dist');
if (existsSync(web))
  app.useStaticAssets(web, {
    setHeaders: (res, path) =>
      /[\\/]assets[\\/]/.test(path) &&
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable'),
  });
app.enableShutdownHooks();

const port = Number(process.env.PORT ?? 3001);
await app.listen(port);
const log = new Logger('Ladrilho');
log.warn('Este servidor está depreciado: o jogo usa o de apps/server-rust (pnpm dev).');
log.log(`Mesa posta em http://localhost:${port}`);
