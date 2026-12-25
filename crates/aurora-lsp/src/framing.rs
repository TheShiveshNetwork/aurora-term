//! The `Content-Length` framing that language servers use over stdio.

use std::io::{Error, ErrorKind, Result};

use tokio::io::{AsyncBufRead, AsyncBufReadExt, AsyncReadExt, AsyncWrite, AsyncWriteExt};

const MAX_HEADER_BYTES: u64 = 8 * 1024;
const MAX_MESSAGE_BYTES: usize = 256 * 1024 * 1024;

pub(crate) async fn write_message(
    writer: &mut (impl AsyncWrite + Unpin),
    message: &str,
) -> Result<()> {
    let header = format!("Content-Length: {}\r\n\r\n", message.len());
    writer.write_all(header.as_bytes()).await?;
    writer.write_all(message.as_bytes()).await?;
    writer.flush().await
}

/// Read the next message, or `None` once the stream has ended.
pub(crate) async fn read_message(
    reader: &mut (impl AsyncBufRead + Unpin),
) -> Result<Option<String>> {
    let mut length = None;
    loop {
        let mut line = String::new();
        let read = (&mut *reader)
            .take(MAX_HEADER_BYTES)
            .read_line(&mut line)
            .await?;
        if read == 0 {
            return Ok(None);
        }
        if !line.ends_with('\n') {
            return Err(invalid("unterminated header line"));
        }
        let line = line.trim_end();
        if line.is_empty() {
            break;
        }
        if let Some((name, value)) = line.split_once(':') {
            if name.eq_ignore_ascii_case("content-length") {
                length = value.trim().parse::<usize>().ok();
            }
        }
    }

    let length = length.ok_or_else(|| invalid("message without a valid Content-Length"))?;
    if length > MAX_MESSAGE_BYTES {
        return Err(invalid("message is too large"));
    }
    let mut body = vec![0; length];
    reader.read_exact(&mut body).await?;
    Ok(Some(String::from_utf8_lossy(&body).into_owned()))
}

fn invalid(reason: &str) -> Error {
    Error::new(ErrorKind::InvalidData, reason)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn messages_survive_a_round_trip() {
        let mut stream = Vec::new();
        write_message(&mut stream, "{\"a\":\"é\"}").await.unwrap();
        write_message(&mut stream, "{}").await.unwrap();

        let mut reader = stream.as_slice();
        let first = read_message(&mut reader).await.unwrap();
        assert_eq!(first.as_deref(), Some("{\"a\":\"é\"}"));
        let second = read_message(&mut reader).await.unwrap();
        assert_eq!(second.as_deref(), Some("{}"));
        assert_eq!(read_message(&mut reader).await.unwrap(), None);
    }

    #[tokio::test]
    async fn header_names_ignore_case_and_other_headers_are_skipped() {
        let mut reader: &[u8] = b"Content-Type: x\r\ncontent-length: 2\r\n\r\n{}";
        let message = read_message(&mut reader).await.unwrap();
        assert_eq!(message.as_deref(), Some("{}"));
    }

    #[tokio::test]
    async fn hostile_lengths_are_rejected_before_allocating() {
        for header in ["Content-Length: 99999999999999\r\n\r\n", "X: 1\r\n\r\n"] {
            let mut reader = header.as_bytes();
            assert!(read_message(&mut reader).await.is_err());
        }
    }
}
