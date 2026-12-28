//! `ladrilho-server health`: pergunta ao servidor daqui se ele atende. É a conferência do Docker, numa imagem sem outro programa.
use std::io::{self, Read, Write};
use std::net::{Ipv4Addr, TcpStream};
use std::time::Duration;

/// Menos que os 3 segundos que o Docker espera.
const PATIENCE: Duration = Duration::from_secs(2);

pub fn check(port: u16) -> io::Result<()> {
    let mut tcp = TcpStream::connect_timeout(&(Ipv4Addr::LOCALHOST, port).into(), PATIENCE)?;
    tcp.set_read_timeout(Some(PATIENCE))?;
    tcp.write_all(b"GET /health HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n")?;
    let mut status = [0; 12];
    tcp.read_exact(&mut status)?;
    if &status == b"HTTP/1.1 200" {
        Ok(())
    } else {
        Err(io::Error::other(String::from_utf8_lossy(&status).into_owned()))
    }
}

#[cfg(test)]
mod tests {
    use std::net::TcpListener;
    use std::thread;

    use super::*;

    /// Um servidor que responde sempre a mesma coisa, uma vez.
    fn answering(text: &'static str) -> u16 {
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let port = listener.local_addr().unwrap().port();
        thread::spawn(move || {
            let (mut tcp, _) = listener.accept().unwrap();
            let _ = tcp.read(&mut [0; 256]);
            let _ = tcp.write_all(text.as_bytes());
        });
        port
    }

    #[test]
    fn so_esta_bem_quem_responde_200() {
        assert!(check(answering("HTTP/1.1 200 OK\r\n\r\n")).is_ok());
        assert!(check(answering("HTTP/1.1 500 Internal Server Error\r\n\r\n")).is_err());
        assert!(check(answering("")).is_err());
    }

    #[test]
    fn porta_fechada_e_falha() {
        let port = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap().local_addr().unwrap().port();
        assert!(check(port).is_err());
    }
}
