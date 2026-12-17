use std::net::TcpListener;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DesktopPorts {
    pub pg_port: u16,
    pub api_port: u16,
    pub web_port: u16,
}

pub fn allocate_loopback_ports() -> Result<DesktopPorts, String> {
    let pg = TcpListener::bind(("127.0.0.1", 0))
        .map_err(|e| format!("No se pudo reservar el puerto de PostgreSQL: {e}"))?;
    let api = TcpListener::bind(("127.0.0.1", 0))
        .map_err(|e| format!("No se pudo reservar el puerto del API: {e}"))?;
    let web = TcpListener::bind(("127.0.0.1", 0))
        .map_err(|e| format!("No se pudo reservar el puerto web: {e}"))?;

    let port = |listener: &TcpListener| {
        listener
            .local_addr()
            .map(|addr| addr.port())
            .map_err(|e| format!("No se pudo leer el puerto reservado: {e}"))
    };

    Ok(DesktopPorts {
        pg_port: port(&pg)?,
        api_port: port(&api)?,
        web_port: port(&web)?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn allocates_three_distinct_loopback_ports() {
        let ports = allocate_loopback_ports().expect("ports should allocate");
        assert_ne!(ports.pg_port, 0);
        assert_ne!(ports.api_port, 0);
        assert_ne!(ports.web_port, 0);
        assert_ne!(ports.pg_port, ports.api_port);
        assert_ne!(ports.pg_port, ports.web_port);
        assert_ne!(ports.api_port, ports.web_port);
    }
}
