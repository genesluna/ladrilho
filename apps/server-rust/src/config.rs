//! As variáveis de ambiente, lidas uma vez só, na partida. Os nomes e os padrões são os do servidor em TypeScript.
use std::env;
use std::path::PathBuf;

use serde_json::json;

use crate::contract::IceServer;
use crate::db::Error;

pub struct Config {
    pub port: u16,
    pub database_url: String,
    /// A pasta do front compilado, se ela existe.
    pub web: Option<PathBuf>,
    pub ice: Vec<IceServer>,
}

impl Config {
    pub fn from_env() -> Result<Self, Error> {
        let near = concat!(env!("CARGO_MANIFEST_DIR"), "/../web/dist");
        let web = env::var_os("WEB_DIST").map_or_else(|| near.into(), PathBuf::from);
        Ok(Config {
            port: port()?,
            database_url: env::var("DATABASE_URL")
                .map_err(|_| "defina DATABASE_URL: este servidor não tem banco embutido")?,
            web: web.is_dir().then_some(web),
            ice: ice_servers(|name| env::var(name).ok()),
        })
    }
}

pub fn port() -> Result<u16, Error> {
    Ok(env::var("PORT").map_or(Ok(3001), |port| port.parse())?)
}

/// STUN público por padrão. Um TURN próprio cobre redes que bloqueiam conexão direta.
fn ice_servers(var: impl Fn(&str) -> Option<String>) -> Vec<IceServer> {
    let stun = var("STUN_URL").unwrap_or_else(|| "stun:stun.l.google.com:19302".into());
    let stun = (!stun.is_empty()).then(|| IceServer { urls: json!(stun), username: None, credential: None });
    let turn = var("TURN_URL").filter(|urls| !urls.is_empty()).map(|urls| IceServer {
        urls: json!(urls.split(',').collect::<Vec<_>>()),
        username: var("TURN_USERNAME"),
        credential: var("TURN_CREDENTIAL"),
    });
    stun.into_iter().chain(turn).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sem_nada_vale_o_stun_publico_e_vazio_desliga() {
        assert_eq!(ice_servers(|_| None).len(), 1);
        assert!(ice_servers(|_| Some(String::new())).is_empty());
        let both = ice_servers(|name| (name == "TURN_URL").then(|| "turn:a,turns:b".into()));
        assert_eq!(serde_json::to_string(&both[1]).unwrap(), r#"{"urls":["turn:a","turns:b"]}"#);
    }
}
