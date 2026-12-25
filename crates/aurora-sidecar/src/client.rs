use std::time::Duration;

use aurora_core::AppError;
use reqwest::{RequestBuilder, Response, Url};
use serde::de::DeserializeOwned;
use serde::Serialize;

/// HTTP client for one running agent process.
#[derive(Clone)]
pub struct SidecarClient {
    http: reqwest::Client,
    base_url: Url,
    token: String,
}

impl SidecarClient {
    pub(crate) fn new(http: reqwest::Client, port: u16, token: String) -> Result<Self, AppError> {
        let base_url = Url::parse(&format!("http://127.0.0.1:{port}"))
            .map_err(|e| AppError::Sidecar(format!("Invalid agent address: {e}")))?;
        Ok(Self {
            http,
            base_url,
            token,
        })
    }

    pub(crate) fn token(&self) -> &str {
        &self.token
    }

    pub async fn get<R: DeserializeOwned>(
        &self,
        path: &[&str],
        query: &[(&str, &str)],
        timeout: Duration,
    ) -> Result<R, AppError> {
        let request = self.http.get(self.url(path)?).query(query);
        read_json(self.send(request, timeout).await?).await
    }

    pub async fn post<R: DeserializeOwned>(
        &self,
        path: &[&str],
        body: &impl Serialize,
        timeout: Duration,
    ) -> Result<R, AppError> {
        let request = self.http.post(self.url(path)?).json(body);
        read_json(self.send(request, timeout).await?).await
    }

    pub async fn delete(&self, path: &[&str], timeout: Duration) -> Result<(), AppError> {
        let request = self.http.delete(self.url(path)?);
        self.send(request, timeout).await.map(drop)
    }

    /// Paths are given as segments, so an id inside one is always encoded and
    /// cannot reach another route.
    fn url(&self, path: &[&str]) -> Result<Url, AppError> {
        let mut url = self.base_url.clone();
        url.path_segments_mut()
            .map_err(|()| AppError::Sidecar("Invalid agent address".to_string()))?
            .extend(path);
        Ok(url)
    }

    async fn send(&self, request: RequestBuilder, timeout: Duration) -> Result<Response, AppError> {
        let response = request
            .bearer_auth(&self.token)
            .timeout(timeout)
            .send()
            .await
            .map_err(|e| {
                AppError::Sidecar(if e.is_connect() {
                    "The AI agent is not responding. Restart the application, or check the \
                     provider configuration in Settings."
                        .to_string()
                } else {
                    format!("Failed to contact aurora-agent: {e}")
                })
            })?;
        let status = response.status();
        if status.is_success() {
            Ok(response)
        } else {
            Err(AppError::Sidecar(format!(
                "aurora-agent answered with status {status}"
            )))
        }
    }
}

async fn read_json<R: DeserializeOwned>(response: Response) -> Result<R, AppError> {
    response
        .json()
        .await
        .map_err(|e| AppError::Sidecar(format!("Failed to parse the aurora-agent response: {e}")))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ids_cannot_escape_their_path_segment() {
        let client = SidecarClient::new(reqwest::Client::new(), 80, String::new()).unwrap();
        let url = client
            .url(&["api", "memory", "thread", "../../x?y#z"])
            .unwrap();
        assert_eq!(url.path(), "/api/memory/thread/..%2F..%2Fx%3Fy%23z");
        assert!(url.query().is_none());
    }
}
