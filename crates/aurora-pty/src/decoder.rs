/// Decodes a UTF-8 byte stream that arrives in arbitrary slices. A character
/// split across two reads is held back until the rest of it arrives.
#[derive(Default)]
pub(crate) struct Utf8Decoder {
    incomplete: Vec<u8>,
}

impl Utf8Decoder {
    pub(crate) fn decode(&mut self, bytes: &[u8]) -> String {
        let mut input = std::mem::take(&mut self.incomplete);
        input.extend_from_slice(bytes);

        let mut decoded = String::with_capacity(input.len());
        let mut chunks = input.utf8_chunks().peekable();
        while let Some(chunk) = chunks.next() {
            decoded.push_str(chunk.valid());
            let invalid = chunk.invalid();
            let is_incomplete = chunks.peek().is_none()
                && std::str::from_utf8(invalid).is_err_and(|e| e.error_len().is_none());
            if is_incomplete {
                self.incomplete = invalid.to_vec();
            } else if !invalid.is_empty() {
                decoded.push(char::REPLACEMENT_CHARACTER);
            }
        }
        decoded
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn characters_split_across_reads_are_kept_whole() {
        let text = "a─é😀b";
        let mut decoder = Utf8Decoder::default();
        let decoded: String = text
            .as_bytes()
            .iter()
            .map(|byte| decoder.decode(&[*byte]))
            .collect();
        assert_eq!(decoded, text);
    }

    #[test]
    fn invalid_bytes_are_replaced_without_stalling_the_stream() {
        let mut decoder = Utf8Decoder::default();
        assert_eq!(decoder.decode(b"a\xffb"), "a\u{fffd}b");
        assert_eq!(decoder.decode(b"\xe2\x82"), "");
        assert_eq!(decoder.decode(b"c"), "\u{fffd}c");
    }
}
