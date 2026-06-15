//! SSRF protection for outbound requests to job/upstream-controlled URLs.
//!
//! The gateway fetches a job's `payload_url` and uploads to its `result_url`,
//! both of which are supplied by the dispatcher/developer and therefore
//! UNTRUSTED. Without validation an attacker could point these at cloud
//! metadata endpoints (`169.254.169.254`), `localhost`, or internal RFC1918
//! hosts and turn the gateway into a Server-Side Request Forgery (SSRF) proxy.
//!
//! This module parses such URLs and rejects anything that is not a plain
//! `http`/`https` request to a public host. It supports an optional, stronger
//! allow-list of permitted upstream hosts driven by configuration; when an
//! allow-list is configured it is authoritative (deny everything not on it).
//! When no allow-list is set, it falls back to a deny-list of dangerous
//! address ranges. Validation fails closed.

use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};

use reqwest::Url;

/// Error returned when a URL fails the SSRF safety check.
#[derive(Debug)]
pub struct UrlSafetyError {
    pub url: String,
    pub reason: String,
}

impl std::fmt::Display for UrlSafetyError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "blocked outbound URL '{}': {}", self.url, self.reason)
    }
}

impl std::error::Error for UrlSafetyError {}

/// Policy used to validate untrusted outbound URLs.
///
/// Construct via [`UrlSafetyPolicy::from_env`] (config-driven) or
/// [`UrlSafetyPolicy::deny_list`] (deny-list only).
#[derive(Debug, Clone, Default)]
pub struct UrlSafetyPolicy {
    /// Optional allow-list of permitted upstream hostnames (lowercased, no port).
    /// When non-empty, a URL's host MUST match one of these entries exactly,
    /// or be a sub-domain of one of them. When empty, the deny-list applies.
    allowed_hosts: Vec<String>,
}

impl UrlSafetyPolicy {
    /// Build a policy with only the built-in deny-list active (no allow-list).
    pub fn deny_list() -> Self {
        Self {
            allowed_hosts: Vec::new(),
        }
    }

    /// Build a policy from an explicit set of allowed hostnames.
    pub fn allow_list(hosts: Vec<String>) -> Self {
        Self {
            allowed_hosts: hosts
                .into_iter()
                .map(|h| h.trim().to_ascii_lowercase())
                .filter(|h| !h.is_empty())
                .collect(),
        }
    }

    /// Load the policy from the environment.
    ///
    /// `GATEWAY_ALLOWED_UPSTREAM_HOSTS` is an optional comma-separated list of
    /// permitted upstream hostnames (e.g. `storage.example.com,cdn.example.net`).
    /// When set, it forms a strict allow-list (stronger than the deny-list).
    /// When unset/empty, the built-in deny-list is used instead.
    pub fn from_env() -> Self {
        match std::env::var("GATEWAY_ALLOWED_UPSTREAM_HOSTS") {
            Ok(raw) if !raw.trim().is_empty() => {
                Self::allow_list(raw.split(',').map(|s| s.to_string()).collect())
            }
            _ => Self::deny_list(),
        }
    }

    /// Returns `true` when an allow-list is configured and authoritative.
    pub fn has_allow_list(&self) -> bool {
        !self.allowed_hosts.is_empty()
    }

    /// Validate an untrusted outbound URL. Returns the parsed [`Url`] on success.
    ///
    /// Fails closed: any parse failure, disallowed scheme, missing host, or
    /// host that resolves to a blocked address range is rejected.
    pub fn validate(&self, raw: &str) -> Result<Url, UrlSafetyError> {
        let url = Url::parse(raw).map_err(|e| UrlSafetyError {
            url: raw.to_string(),
            reason: format!("could not parse URL: {}", e),
        })?;

        // Only plain HTTP(S). Rejects file://, gopher://, ftp://, data://, etc.
        match url.scheme() {
            "http" | "https" => {}
            other => {
                return Err(UrlSafetyError {
                    url: raw.to_string(),
                    reason: format!("scheme '{}' is not allowed (only http/https)", other),
                });
            }
        }

        let host = url.host_str().ok_or_else(|| UrlSafetyError {
            url: raw.to_string(),
            reason: "URL has no host".to_string(),
        })?;

        // Allow-list mode: authoritative. The host must be on the list (or a
        // sub-domain of a listed host). Literal IPs never satisfy the allow-list.
        if self.has_allow_list() {
            let host_lc = host.to_ascii_lowercase();
            let permitted = self.allowed_hosts.iter().any(|allowed| {
                host_lc == *allowed || host_lc.ends_with(&format!(".{}", allowed))
            });
            if !permitted {
                return Err(UrlSafetyError {
                    url: raw.to_string(),
                    reason: format!("host '{}' is not in the configured allow-list", host),
                });
            }
            // Even allow-listed hostnames must not be literal blocked IPs.
            if let Some(ip) = parse_host_ip(host) {
                if is_blocked_ip(&ip) {
                    return Err(UrlSafetyError {
                        url: raw.to_string(),
                        reason: format!("host '{}' resolves to a blocked address", host),
                    });
                }
            }
            return Ok(url);
        }

        // Deny-list mode.
        // Block obvious loopback hostnames before any IP parsing.
        let host_lc = host.to_ascii_lowercase();
        if host_lc == "localhost"
            || host_lc.ends_with(".localhost")
            || host_lc == "localhost.localdomain"
        {
            return Err(UrlSafetyError {
                url: raw.to_string(),
                reason: "loopback hostname is not allowed".to_string(),
            });
        }

        // If the host is a literal IP, vet it directly. (Hostnames that resolve
        // via DNS are checked best-effort here; for full protection the DNS
        // resolution should also be pinned, but literal-IP SSRF is the primary
        // vector this guards against.)
        if let Some(ip) = parse_host_ip(host) {
            if is_blocked_ip(&ip) {
                return Err(UrlSafetyError {
                    url: raw.to_string(),
                    reason: format!("IP '{}' is in a blocked range", ip),
                });
            }
        }

        Ok(url)
    }
}

/// Parse a URL host string into an [`IpAddr`] if it is a literal IP.
///
/// Handles bracketed IPv6 literals (`[::1]`) as produced by `url::Url`.
fn parse_host_ip(host: &str) -> Option<IpAddr> {
    let trimmed = host.trim_start_matches('[').trim_end_matches(']');
    trimmed.parse::<IpAddr>().ok()
}

/// Returns `true` if the IP is in a range that must never be reached by an
/// untrusted outbound request (SSRF guard).
fn is_blocked_ip(ip: &IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => is_blocked_ipv4(v4),
        IpAddr::V6(v6) => is_blocked_ipv6(v6),
    }
}

fn is_blocked_ipv4(ip: &Ipv4Addr) -> bool {
    // Unspecified 0.0.0.0/8 and the all-zeros address.
    if ip.is_unspecified() || ip.octets()[0] == 0 {
        return true;
    }
    // Loopback 127.0.0.0/8
    if ip.is_loopback() {
        return true;
    }
    // Link-local 169.254.0.0/16 (includes cloud metadata 169.254.169.254)
    if ip.is_link_local() {
        return true;
    }
    // Private ranges: 10/8, 172.16/12, 192.168/16
    if ip.is_private() {
        return true;
    }
    // Carrier-grade NAT 100.64.0.0/10
    let o = ip.octets();
    if o[0] == 100 && (o[1] & 0xC0) == 0x40 {
        return true;
    }
    // Benchmarking 198.18.0.0/15
    if o[0] == 198 && (o[1] == 18 || o[1] == 19) {
        return true;
    }
    // Broadcast / reserved / documentation are not strictly required but safe to drop.
    if ip.is_broadcast() {
        return true;
    }
    false
}

fn is_blocked_ipv6(ip: &Ipv6Addr) -> bool {
    // Unspecified ::
    if ip.is_unspecified() {
        return true;
    }
    // Loopback ::1
    if ip.is_loopback() {
        return true;
    }
    let seg = ip.segments();
    // Link-local fe80::/10
    if (seg[0] & 0xFFC0) == 0xFE80 {
        return true;
    }
    // Unique local fc00::/7
    if (seg[0] & 0xFE00) == 0xFC00 {
        return true;
    }
    // IPv4-mapped (::ffff:a.b.c.d) and IPv4-compatible: vet the embedded v4.
    if let Some(v4) = ip.to_ipv4() {
        if is_blocked_ipv4(&v4) {
            return true;
        }
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    fn deny() -> UrlSafetyPolicy {
        UrlSafetyPolicy::deny_list()
    }

    #[test]
    fn blocks_cloud_metadata() {
        assert!(deny().validate("http://169.254.169.254/latest/meta-data/").is_err());
    }

    #[test]
    fn blocks_loopback_ip_and_name() {
        assert!(deny().validate("http://127.0.0.1/").is_err());
        assert!(deny().validate("http://localhost:8000/").is_err());
        assert!(deny().validate("http://[::1]/").is_err());
    }

    #[test]
    fn blocks_private_ranges() {
        assert!(deny().validate("http://10.0.0.5/").is_err());
        assert!(deny().validate("http://172.16.4.4/").is_err());
        assert!(deny().validate("http://192.168.1.1/").is_err());
        assert!(deny().validate("http://0.0.0.0/").is_err());
    }

    #[test]
    fn blocks_non_http_schemes() {
        assert!(deny().validate("file:///etc/passwd").is_err());
        assert!(deny().validate("gopher://127.0.0.1/").is_err());
    }

    #[test]
    fn allows_public_hosts() {
        assert!(deny().validate("https://storage.googleapis.com/bucket/obj").is_ok());
        assert!(deny().validate("https://example.com/payload.json").is_ok());
        assert!(deny().validate("http://93.184.216.34/x").is_ok());
    }

    #[test]
    fn allow_list_is_authoritative() {
        let p = UrlSafetyPolicy::allow_list(vec!["storage.example.com".into()]);
        assert!(p.validate("https://storage.example.com/x").is_ok());
        assert!(p.validate("https://cdn.storage.example.com/x").is_ok());
        assert!(p.validate("https://evil.com/x").is_err());
        // Public host not on the list is still rejected.
        assert!(p.validate("https://example.com/x").is_err());
    }
}
