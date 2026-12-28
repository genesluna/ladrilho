use std::env;

use axum::serve::ListenerExt;
use ladrilho_server::config::Config;
use ladrilho_server::db::{Db, Error};
use ladrilho_server::review;
use ladrilho_server::tables::Tables;
use ladrilho_server::web::{App, router};
use ladrilho_server::words::Words;
use tokio::net::TcpListener;

/// O que o Nest montava com módulos e injeção é este bloco: cada peça recebe as de que precisa, na ordem.
#[tokio::main]
async fn main() -> Result<(), Error> {
    let config = Config::from_env()?;
    let db = Db::connect(&config.database_url).await?;
    match env::args().nth(1).as_deref() {
        None => {}
        Some("votes") => {
            print!("{}", review::report(&db.to_review().await?));
            return Ok(());
        }
        Some(other) => return Err(format!("comando desconhecido: {other}. Só existe `votes`").into()),
    }
    let words = Words::load(db).await?;
    let tables = Tables::new(words.clone(), config.ice);
    let app = router(App { tables, words }, config.web.as_deref());

    // Só aqui a porta abre: antes disso, faltariam as migrações ou as palavras.
    let listener = TcpListener::bind(("0.0.0.0", config.port)).await?;
    // Sem isto o sistema junta mensagens pequenas antes de enviar, e cada letra digitada é uma. O Node já desliga sozinho.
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
