use std::net::TcpListener;

pub const PREFERRED_PG_PORT: u16 = 47820;
pub const PREFERRED_APP_PORT: u16 = 47821;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DesktopPorts {
    pub pg_port: u16,
    pub api_port: u16,
    pub web_port: u16,
}

pub fn allocate_preferred_or_ephemeral(preferred: u16, exclude: &[u16]) -> Result<u16, String> {
    if !exclude.contains(&preferred) {
        if let Ok(listener) = TcpListener::bind(("127.0.0.1", preferred)) {
            return listener.local_addr().map(|a| a.port()).map_err(|e| e.to_string());
        }
    }
    let mut reserved = Vec::new();
    loop {
        let listener = TcpListener::bind(("127.0.0.1", 0)).map_err(|e| e.to_string())?;
        let port = listener.local_addr().map_err(|e| e.to_string())?.port();
        if !exclude.contains(&port) { return Ok(port); }
        reserved.push(listener);
    }
}

pub fn allocate_loopback_ports() -> Result<DesktopPorts, String> {
    let pg_port = allocate_preferred_or_ephemeral(PREFERRED_PG_PORT, &[])?;
    let app_port = allocate_preferred_or_ephemeral(PREFERRED_APP_PORT, &[pg_port])?;
    Ok(DesktopPorts { pg_port, api_port: app_port, web_port: app_port })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn allocates_database_and_unified_app_port() {
        let ports = allocate_loopback_ports().unwrap();
        assert_ne!(ports.pg_port, 0);
        assert_ne!(ports.pg_port, ports.api_port);
        assert_eq!(ports.api_port, ports.web_port);
    }

    #[test]
    fn prefers_free_port_and_falls_back_when_bound_or_excluded() {
        let occupied = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let port = occupied.local_addr().unwrap().port();
        assert_ne!(allocate_preferred_or_ephemeral(port, &[]).unwrap(), port);
        drop(occupied);
        assert_eq!(allocate_preferred_or_ephemeral(port, &[]).unwrap(), port);
        assert_ne!(allocate_preferred_or_ephemeral(port, &[port]).unwrap(), port);
    }
}
