//! Um banco Postgres só para um teste.
use std::sync::atomic::{AtomicU32, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};
use std::{env, process, thread};

use tokio_postgres::types::ToSql;
use tokio_postgres::{NoTls, Row};

use super::Db;

/// Criado vazio e já migrado, com nome único para os testes rodarem em paralelo. Some no fim, mesmo se o teste falhar.
pub struct TestDb {
    pub db: Db,
    pub url: String,
    server: String,
    name: String,
}

impl TestDb {
    pub async fn new() -> Self {
        static COUNT: AtomicU32 = AtomicU32::new(0);
        let server = env::var("TEST_DATABASE_URL")
            .expect("defina TEST_DATABASE_URL com um Postgres em que os testes possam criar bancos");
        let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        let name = format!("teste_{}_{now}_{}", process::id(), COUNT.fetch_add(1, Ordering::Relaxed));
        admin(&server, &format!("create database {name}")).await;
        let url = format!("{}/{name}", server.rsplit_once('/').expect("TEST_DATABASE_URL sem o nome do banco").0);
        let db = Db::connect(&url).await.unwrap();
        TestDb { db, url, server, name }
    }

    /// Uma consulta direta, para o que o servidor não oferece: mexer nas datas e ler as tabelas.
    pub async fn sql(&self, sql: &str, params: &[&(dyn ToSql + Sync)]) -> Vec<Row> {
        self.db.pool.get().await.unwrap().query(sql, params).await.unwrap()
    }
}

impl Drop for TestDb {
    fn drop(&mut self) {
        let (server, sql) = (self.server.clone(), format!("drop database if exists {} with (force)", self.name));
        // `drop` não espera por futuros, e o runtime do teste está parado aqui: a limpeza leva o seu, em outra thread.
        let clean = thread::spawn(move || {
            let runtime = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap();
            runtime.block_on(admin(&server, &sql));
        });
        if clean.join().is_err() {
            eprintln!("O banco de teste {} ficou no servidor", self.name);
        }
    }
}

async fn admin(url: &str, sql: &str) {
    let (client, connection) = tokio_postgres::connect(url, NoTls).await.expect("sem conexão com TEST_DATABASE_URL");
    tokio::spawn(connection);
    client.batch_execute(sql).await.unwrap();
}
