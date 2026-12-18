use std::io::Cursor;

use cadmpeg_codec_inventor::InventorCodec;
use cadmpeg_codec_step::{write_step, StepSchema, StepUnsupportedPolicy, StepWriteOptions};
use cadmpeg_ir::{Codec, DecodeOptions};
use wasm_bindgen::prelude::*;

fn js_error<E: std::fmt::Display>(prefix: &str, error: E) -> JsValue {
    JsValue::from_str(&format!("{prefix}: {error}"))
}

#[wasm_bindgen]
pub fn ipt_to_step(ipt: &[u8], file_name: &str) -> Result<Vec<u8>, JsValue> {
    if ipt.len() < 8 {
        return Err(JsValue::from_str("IPT слишком маленький"));
    }

    const CFB_MAGIC: [u8; 8] = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];
    if ipt[..8] != CFB_MAGIC {
        return Err(JsValue::from_str("Это не Compound File Binary/OLE файл Inventor"));
    }

    let mut input = Cursor::new(ipt);
    let decoded = InventorCodec
        .decode(&mut input, &DecodeOptions::default())
        .map_err(|e| js_error("Inventor decode failed", e))?;

    let ir = decoded.ir();
    if ir.model.bodies.is_empty() && ir.model.faces.is_empty() {
        let details = decoded
            .report()
            .losses
            .iter()
            .take(8)
            .map(|loss| loss.message.as_str())
            .collect::<Vec<_>>()
            .join(" | ");

        return Err(JsValue::from_str(&format!(
            "Геометрия не была извлечена. {}",
            details
        )));
    }

    let product_name = file_name
        .rsplit_once('.')
        .map(|(stem, _)| stem)
        .unwrap_or(file_name)
        .to_string();

    let options = StepWriteOptions {
        schema: StepSchema::Ap242Edition3,
        unsupported: StepUnsupportedPolicy::Report,
        product_name,
        author: String::new(),
        organization: String::new(),
        timestamp: String::new(),
        originating_system: "3dwebengine/cadmpeg".into(),
    };

    let mut step = Vec::<u8>::new();
    write_step(ir, &mut step, &options).map_err(|e| js_error("STEP export failed", e))?;
    if step.is_empty() {
        return Err(JsValue::from_str("STEP writer вернул пустой файл"));
    }

    Ok(step)
}
