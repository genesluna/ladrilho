use std::env;

use axum::serve::ListenerExt;
use ladrilho_server::config::{self, Config};
use ladrilho_server::db::{Db, Error};
use ladrilho_server::tables::Tables;
use ladrilho_server::web::{App, router};
use ladrilho_server::words::Words;
use ladrilho_server::{health, review};
use tokio::net::TcpListener;

#[tokio::main]
async fn main() -> Result<(), Error> {
    match env::args().nth(1).as_deref() {
        None => serve().await,
        Some("health") => Ok(health::check(config::port()?)?),
        Some("votes") => {
            let db = Db::connect(&Config::from_env()?.database_url).await?;
            print!("{}", review::report(&db.to_review().await?));
            Ok(())
        }
        Some(other) => Err(format!("comando desconhecido: {other}. Existem `health` e `votes`").into()),
    }
}

/// Monta o servidor: cada peça recebe as de que precisa, na ordem.
async fn serve() -> Result<(), Error> {
    let config = Config::from_env()?;
    let db = Db::connect(&config.database_url).await?;
    let words = Words::load(db).await?;
    let tables = Tables::new(words.clone(), config.ice);
    let app = router(App { tables, words }, config.web.as_deref());

    // Só aqui a porta abre: antes disso, faltariam as migrações ou as palavras.
    let listener = TcpListener::bind(("0.0.0.0", config.port)).await?;
    // Sem isto o sistema junta mensagens pequenas antes de enviar, e cada letra digitada é uma.
    let listener = listener.tap_io(|tcp| {
        let _ = tcp.set_nodelay(true);
    });
    println!("Mesa posta em http://localhost:{}", config.port);
    axum::serve(listener, app).with_graceful_shutdown(stop()).await?;
    Ok(())
}

/// Ctrl+C no terminal, ou o SIGTERM de quem troca a versão.
async fn stop() {
    #[cfg(unix)]
    {
        use tokio::signal::unix::{SignalKind, signal};
        if let Ok(mut term) = signal(SignalKind::terminate()) {
            tokio::select! {
                _ = term.recv() => {}
                _ = tokio::signal::ctrl_c() => {}
            }
            return;
        }
    }
    let _ = tokio::signal::ctrl_c().await;
}
