use std::cell::RefCell;
use std::fmt::Write as _;

thread_local! {
    static RESULT_BUF: RefCell<Vec<u8>> = RefCell::new(Vec::with_capacity(4096));
}

const MAX_INPUT_BYTES: usize = 8 * 1024 * 1024;
const FIELD_SEP: char = '\x1f';
const RECORD_SEP: char = '\x1e';

fn set_result_bytes(bytes: &[u8]) {
    RESULT_BUF.with(|cell| {
        let mut buf = cell.borrow_mut();
        buf.clear();
        buf.extend_from_slice(bytes);
    });
}

fn read_utf8_slice<'a>(ptr: *const u8, len: usize) -> Option<&'a str> {
    if len == 0 {
        return Some("");
    }
    if ptr.is_null() || len > MAX_INPUT_BYTES {
        return None;
    }
    // SAFETY: Caller allocated `len` bytes inside linear memory via `wasm_alloc`
    // and keeps the slice immutable until this synchronous call completes.
    let bytes = unsafe { std::slice::from_raw_parts(ptr, len) };
    std::str::from_utf8(bytes).ok()
}

/// Allocates `len` bytes in linear memory for host-to-WASM UTF-8 transfers.
#[unsafe(no_mangle)]
pub extern "C" fn wasm_alloc(len: usize) -> *mut u8 {
    if len == 0 || len > MAX_INPUT_BYTES {
        return std::ptr::null_mut();
    }
    let mut vec = Vec::<u8>::with_capacity(len);
    let ptr = vec.as_mut_ptr();
    std::mem::forget(vec);
    ptr
}

/// Frees a buffer previously allocated by `wasm_alloc` with identical capacity `len`.
#[unsafe(no_mangle)]
pub extern "C" fn wasm_dealloc(ptr: *mut u8, len: usize) {
    if ptr.is_null() || len == 0 || len > MAX_INPUT_BYTES {
        return;
    }
    // SAFETY: `ptr` was created from `Vec::with_capacity(len)` in `wasm_alloc` and forgotten.
    unsafe {
        let _ = Vec::from_raw_parts(ptr, 0, len);
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn wasm_result_ptr() -> *const u8 {
    RESULT_BUF.with(|cell| cell.borrow().as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn wasm_result_len() -> usize {
    RESULT_BUF.with(|cell| cell.borrow().len())
}

fn push_json_escaped(out: &mut String, input: &str) {
    out.push('"');
    for ch in input.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => {
                let _ = write!(out, "\\u{:04x}", c as u32);
            }
            c => out.push(c),
        }
    }
    out.push('"');
}

#[derive(Clone, Copy)]
struct RelayNodeSpec {
    tier: u8,
    provider: &'static str,
    model: &'static str,
    capability: &'static str,
}

const CLOUD_NODES: [RelayNodeSpec; 6] = [
    RelayNodeSpec {
        tier: 1,
        provider: "OpenCode",
        model: "deepseek-v4.1-flash-free",
        capability: "Text · Vision",
    },
    RelayNodeSpec {
        tier: 2,
        provider: "Cloudflare",
        model: "@cf/qwen/qwen3.8-27b",
        capability: "Text · Vision · Whisper",
    },
    RelayNodeSpec {
        tier: 3,
        provider: "Groq",
        model: "qwen/qwen3.8-27b",
        capability: "Text · Vision · Whisper",
    },
    RelayNodeSpec {
        tier: 4,
        provider: "DreamPrompting",
        model: "groq/qwen/qwen3.8-27b",
        capability: "Text",
    },
    RelayNodeSpec {
        tier: 5,
        provider: "OpenRouter",
        model: "nvidia/nemotron-3.5-super-vl:free",
        capability: "Text · Vision · PDF Parser",
    },
    RelayNodeSpec {
        tier: 6,
        provider: "Gemini",
        model: "gemini-2.5-flash",
        capability: "Text · Vision · Audio/PDF/Video",
    },
];

pub fn build_relay_simulation_json(
    scenario_code: u32,
    stagger_ms: u32,
    connect_ms: u32,
    first_token_ms: u32,
    local_primary: bool,
) -> String {
    let stagger = stagger_ms.clamp(100, 2000);
    let connect = connect_ms.clamp(500, 12000);
    let first_tok = first_token_ms.clamp(800, 15000);

    let (scenario_id, route_mode, race_active, winner_idx): (&str, &str, bool, usize) =
        match scenario_code {
            1 => ("tier1_429_cooldown", "text-race-failover", true, 2),
            2 => ("vision_image", "vision-serial-chain", false, 2),
            3 => ("pdf_document", "native-media-chain", false, 5),
            4 => ("voice_note_whisper", "whisper-plus-text-chain", false, 2),
            5 => ("local_primary_on", "local-ai-primary", false, 0),
            _ => ("text_normal", "text-race", true, 1),
        };

    let mut out = String::with_capacity(2048);
    out.push('{');
    out.push_str("\"scenario\":");
    push_json_escaped(&mut out, scenario_id);
    out.push_str(",\"mode\":");
    push_json_escaped(&mut out, route_mode);
    let _ = write!(
        out,
        ",\"raceActive\":{},\"staggerMs\":{},\"connectBudgetMs\":{},\"firstTokenBudgetMs\":{}",
        if race_active { "true" } else { "false" },
        stagger,
        connect,
        first_tok
    );

    let mut hop_entries: Vec<(u8, &str, &str, &str, &str, u32, u32, &str)> =
        Vec::with_capacity(7);

    if local_primary || scenario_code == 5 {
        let local_won = scenario_code == 5;
        let state = if local_won { "winner" } else { "bypassed" };
        let end_ms = if local_won { 420 } else { connect };
        let note = if local_won {
            "Ternary-Bonsai-2 menjawab sebagai Tier 1 (unlimited)"
        } else {
            "VPS AI tidak dipilih untuk rute media ini"
        };
        hop_entries.push((1, "Local AI VPS", "ternary-bonsai-2-9b", "Text (16K ctx)", state, 0, end_ms, note));
    }

    for (idx, node) in CLOUD_NODES.iter().enumerate() {
        let display_tier = if local_primary || scenario_code == 5 {
            node.tier + 1
        } else {
            node.tier
        };

        let (state, start_ms, end_ms, note): (&str, u32, u32, &str) = match scenario_code {
            // Normal text: Tier 1 fails fast on rate-limit or completes slightly slower; Tier 2 wins race
            0 => match idx {
                0 => ("raced_lost", 0, 690, "Tampil di balapan utama; kalah latensi dari cadangan"),
                1 => ("winner", stagger, stagger + 340, "Respon pertama lolos validasi SSE"),
                _ => ("standby", 0, 0, "Siap siaga di antrean failover"),
            },
            // Tier 1 hits HTTP 429 + persisted Supabase cooldown -> instant failover to Tier 2/3
            1 => match idx {
                0 => ("cooled_down", 0, 140, "HTTP 429 FreeUsageLimitError -> masuk provider_cooldown"),
                1 => ("raced_lost", 140, 140 + connect / 3, "Terkendala jatah neuron, dilewati router"),
                2 => ("winner", 140 + stagger, 140 + stagger + 280, "Groq menjawab cepat dan terverifikasi"),
                _ => ("standby", 0, 0, "Siaga penuh di rantai cadangan"),
            },
            // Vision chain follows dedicated order without text latency race
            2 => match idx {
                2 => ("winner", 0, 760, "Menjawab langsung sebagai prioritas Vision"),
                4 => ("standby", 0, 0, "Cadangan Vision: Nemotron 3.5 Super VL"),
                5 => ("standby", 0, 0, "Cadangan Vision: Gemini 2.5 Flash"),
                1 => ("standby", 0, 0, "Cadangan Vision: Llama 4 Scout / Qwen 3.8"),
                _ => ("bypassed", 0, 0, "Tidak masuk jalur prioritas gambar"),
            },
            // PDF document: Gemini native PDF -> OpenRouter file-parser -> Mammoth/local text
            3 => match idx {
                5 => ("winner", 0, 1180, "Analisis PDF native langsung (tabel, bagan, bab)"),
                4 => ("standby", 0, 0, "Cadangan PDF via plugin file-parser OpenRouter"),
                _ => ("standby", 0, 0, "Jalur fallback ekstraksi teks lokal"),
            },
            // Voice Note: Whisper Groq/CF transcription -> Text AI Chain
            4 => match idx {
                2 => ("winner", 0, 520, "Whisper transkripsi Ogg/Opus lalu dijawab Qwen 3.8"),
                1 => ("standby", 0, 0, "Cadangan Whisper: Cloudflare Workers AI"),
                5 => ("standby", 0, 0, "Fallback audio native: Gemini 2.5 Flash"),
                _ => ("standby", 0, 0, "Siap menampung respons lanjutan"),
            },
            // Local AI Primary ON
            5 => match idx {
                0..=5 => ("standby", 0, 0, "Cloud chain siaga otomatis bila VPS 2 paused/off"),
                _ => ("standby", 0, 0, ""),
            },
            _ => ("standby", 0, 0, ""),
        };

        hop_entries.push((
            display_tier,
            node.provider,
            node.model,
            node.capability,
            state,
            start_ms,
            end_ms,
            note,
        ));
    }

    let resolved_winner = if scenario_code == 5 {
        "Local AI VPS / ternary-bonsai-2-9b"
    } else if winner_idx < CLOUD_NODES.len() {
        CLOUD_NODES[winner_idx].provider
    } else {
        CLOUD_NODES[0].provider
    };
    let total_budget = hop_entries
        .iter()
        .filter(|h| h.4 == "winner")
        .map(|h| h.6)
        .max()
        .unwrap_or(420);

    out.push_str(",\"winner\":");
    push_json_escaped(&mut out, resolved_winner);
    let _ = write!(out, ",\"simulatedLatencyMs\":{}", total_budget);
    out.push_str(",\"hops\":[");

    for (i, hop) in hop_entries.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        out.push('{');
        let _ = write!(out, "\"tier\":{}", hop.0);
        out.push_str(",\"provider\":");
        push_json_escaped(&mut out, hop.1);
        out.push_str(",\"model\":");
        push_json_escaped(&mut out, hop.2);
        out.push_str(",\"capability\":");
        push_json_escaped(&mut out, hop.3);
        out.push_str(",\"state\":");
        push_json_escaped(&mut out, hop.4);
        let _ = write!(out, ",\"startMs\":{},\"endMs\":{}", hop.5, hop.6);
        out.push_str(",\"note\":");
        push_json_escaped(&mut out, hop.7);
        out.push('}');
    }
    out.push_str("]}");
    out
}

#[unsafe(no_mangle)]
pub extern "C" fn wasm_simulate_relay(
    scenario_code: u32,
    stagger_ms: u32,
    connect_ms: u32,
    first_token_ms: u32,
    local_primary: u32,
) -> i32 {
    let json = build_relay_simulation_json(
        scenario_code,
        stagger_ms,
        connect_ms,
        first_token_ms,
        local_primary != 0,
    );
    set_result_bytes(json.as_bytes());
    0
}

pub fn filter_and_score_records(payload: &str, query: &str) -> String {
    let q_lower = query.trim().to_ascii_lowercase();
    let terms: Vec<&str> = q_lower.split_whitespace().collect();

    let mut matched: Vec<(&str, i32, usize)> = Vec::new();
    let mut total_tokens: u64 = 0;
    let mut wa_count: u64 = 0;
    let mut tg_count: u64 = 0;
    let mut group_count: u64 = 0;

    for (order_idx, raw_rec) in payload.split(RECORD_SEP).enumerate() {
        if raw_rec.is_empty() {
            continue;
        }
        let mut fields = raw_rec.split(FIELD_SEP);
        let id = fields.next().unwrap_or("");
        let platform = fields.next().unwrap_or("");
        let scope = fields.next().unwrap_or("");
        let chat_id = fields.next().unwrap_or("");
        let via = fields.next().unwrap_or("");
        let prompt = fields.next().unwrap_or("");
        let reply = fields.next().unwrap_or("");
        let tokens: u64 = fields.next().unwrap_or("0").parse().unwrap_or(0);

        if id.is_empty() {
            continue;
        }

        let mut score: i32 = 0;
        if terms.is_empty() {
            score = 1;
        } else {
            let id_l = chat_id.to_ascii_lowercase();
            let via_l = via.to_ascii_lowercase();
            let prompt_l = prompt.to_ascii_lowercase();
            let reply_l = reply.to_ascii_lowercase();
            let plat_l = platform.to_ascii_lowercase();
            let scope_l = scope.to_ascii_lowercase();

            let mut all_match = true;
            for term in &terms {
                let mut term_hit = 0;
                if id_l.contains(term) {
                    term_hit += 12;
                }
                if via_l.contains(term) {
                    term_hit += 9;
                }
                if plat_l.contains(term) || scope_l.contains(term) {
                    term_hit += 6;
                }
                if prompt_l.contains(term) {
                    term_hit += 5;
                }
                if reply_l.contains(term) {
                    term_hit += 3;
                }
                if term_hit == 0 {
                    all_match = false;
                    break;
                }
                score += term_hit;
            }
            if !all_match {
                continue;
            }
        }

        total_tokens = total_tokens.saturating_add(tokens);
        if platform.eq_ignore_ascii_case("whatsapp") {
            wa_count += 1;
        } else if platform.eq_ignore_ascii_case("telegram") {
            tg_count += 1;
        }
        if scope.eq_ignore_ascii_case("group") {
            group_count += 1;
        }

        matched.push((id, score, order_idx));
    }

    if !terms.is_empty() {
        matched.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.2.cmp(&b.2)));
    }

    let count = matched.len() as u64;
    let avg_tokens = if count > 0 { total_tokens / count } else { 0 };

    let mut out = String::with_capacity(256 + matched.len() * 10);
    let _ = write!(
        out,
        "{{\"count\":{},\"totalTokens\":{},\"avgTokens\":{},\"waCount\":{},\"tgCount\":{},\"groupCount\":{},\"matchedIds\":[",
        count, total_tokens, avg_tokens, wa_count, tg_count, group_count
    );
    for (idx, item) in matched.iter().enumerate() {
        if idx > 0 {
            out.push(',');
        }
        out.push_str(item.0);
    }
    out.push_str("]}");
    out
}

#[unsafe(no_mangle)]
pub extern "C" fn wasm_filter_and_score_records(
    data_ptr: *const u8,
    data_len: usize,
    query_ptr: *const u8,
    query_len: usize,
) -> i32 {
    let Some(payload) = read_utf8_slice(data_ptr, data_len) else {
        set_result_bytes(b"{\"error\":\"invalid payload\"}");
        return -1;
    };
    let Some(query) = read_utf8_slice(query_ptr, query_len) else {
        set_result_bytes(b"{\"error\":\"invalid query\"}");
        return -2;
    };
    let json = filter_and_score_records(payload, query);
    set_result_bytes(json.as_bytes());
    0
}

fn append_safe_csv_cell(out: &mut String, cell: &str) {
    out.push('"');
    if let Some(first) = cell.chars().next()
        && matches!(first, '=' | '+' | '-' | '@' | '\t' | '\r')
    {
        out.push('\'');
    }
    for ch in cell.chars() {
        if ch == '"' {
            out.push_str("\"\"");
        } else {
            out.push(ch);
        }
    }
    out.push('"');
}

pub fn format_csv_from_records(payload: &str) -> String {
    let mut out = String::with_capacity(256 + payload.len());
    out.push('\u{FEFF}');
    out.push_str("ID,Tanggal,Jam,Waktu_Lokal,Platform,Ruang,Chat_ID,Pertanyaan_User,Jawaban_Bot,Model_Via,Context_Tokens,Output_Tokens,Total_Tokens,Waktu_UTC\n");

    for raw_rec in payload.split(RECORD_SEP) {
        if raw_rec.is_empty() {
            continue;
        }
        let cols: Vec<&str> = raw_rec.split(FIELD_SEP).collect();
        if cols.len() < 14 {
            continue;
        }
        // Col 0: numeric id
        out.push_str(cols[0].trim());
        for col in &cols[1..=9] {
            out.push(',');
            append_safe_csv_cell(&mut out, col);
        }
        // Cols 10..=12: numeric token counts
        for col in &cols[10..=12] {
            out.push(',');
            out.push_str(col.trim());
        }
        // Col 13: Waktu_UTC
        out.push(',');
        append_safe_csv_cell(&mut out, cols[13]);
        out.push('\n');
    }
    out
}

#[unsafe(no_mangle)]
pub extern "C" fn wasm_format_csv_rows(data_ptr: *const u8, data_len: usize) -> i32 {
    let Some(payload) = read_utf8_slice(data_ptr, data_len) else {
        set_result_bytes(b"");
        return -1;
    };
    let csv = format_csv_from_records(payload);
    set_result_bytes(csv.as_bytes());
    0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn relay_simulation_covers_all_scenarios() {
        let normal = build_relay_simulation_json(0, 400, 3000, 4000, false);
        assert!(normal.contains("\"scenario\":\"text_normal\""));
        assert!(normal.contains("\"raceActive\":true"));
        assert!(normal.contains("\"winner\":\"Cloudflare\""));

        let cooled = build_relay_simulation_json(1, 400, 3000, 4000, false);
        assert!(cooled.contains("\"state\":\"cooled_down\""));
        assert!(cooled.contains("\"winner\":\"Groq\""));

        let local = build_relay_simulation_json(5, 400, 3000, 4000, true);
        assert!(local.contains("\"provider\":\"Local AI VPS\""));
        assert!(local.contains("\"winner\":\"Local AI VPS / ternary-bonsai-2-9b\""));
    }

    #[test]
    fn search_scores_and_counts_accurately() {
        let rows = format!(
            "10{f}whatsapp{f}private{f}wa_628123{f}groq/qwen{f}tolong buat pengingat{f}Siap dicatat{f}120\
            {r}11{f}telegram{f}group{f}-100888{f}gemini/flash{f}cuaca jakarta hari ini{f}Cerah berawan{f}240",
            f = FIELD_SEP,
            r = RECORD_SEP
        );
        let res = filter_and_score_records(&rows, "groq pengingat");
        assert!(res.contains("\"count\":1"));
        assert!(res.contains("\"waCount\":1"));
        assert!(res.contains("\"matchedIds\":[10]"));

        let all = filter_and_score_records(&rows, "");
        assert!(all.contains("\"count\":2"));
        assert!(all.contains("\"totalTokens\":360"));
        assert!(all.contains("\"groupCount\":1"));
    }

    #[test]
    fn csv_neutralizes_formula_injection_and_escapes_quotes() {
        let row = format!(
            "42{f}2026-12-11{f}20:00:00{f}2026-12-11 20:00:00 WIB{f}whatsapp{f}Privat{f}wa_62811{f}=CMD|\"calc\"!A0{f}Balasan \"aman\"{f}groq/qwen{f}100{f}20{f}120{f}2026-12-11T13:00:00Z",
            f = FIELD_SEP
        );
        let csv = format_csv_from_records(&row);
        assert!(csv.starts_with('\u{FEFF}'));
        assert!(csv.contains("\"'=CMD|\"\"calc\"\"!A0\""));
        assert!(csv.contains("\"Balasan \"\"aman\"\"\""));
    }
}
