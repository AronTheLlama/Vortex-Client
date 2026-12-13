use serde_json::Value;
use std::collections::HashMap;
use std::path::PathBuf;
use std::process::Stdio;
use std::sync::Arc;
use tauri::Emitter;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, ChildStdin};
use tokio::sync::{oneshot, Mutex};

type PendingMap = Arc<Mutex<HashMap<u64, oneshot::Sender<Result<Value, String>>>>>;

pub struct SidecarHandle {
    child: Arc<Mutex<Child>>,
    stdin: Arc<Mutex<ChildStdin>>,
    next_id: Arc<Mutex<u64>>,
    pending: PendingMap,
}

impl SidecarHandle {
    pub fn call_boxed(&self, method: &str, params: Value) -> std::pin::Pin<Box<dyn std::future::Future<Output = Result<Value, String>> + Send + 'static>> {
        let method = method.to_string();
        let stdin = self.stdin.clone(); let next_id = self.next_id.clone(); let pending = self.pending.clone();
        Box::pin(async move {
            let id = { let mut g = next_id.lock().await; *g += 1; *g };
            let (tx, rx) = oneshot::channel();
            pending.lock().await.insert(id, tx);
            let req = serde_json::json!({ "id": id, "method": method, "params": params });
            let line = serde_json::to_string(&req).map_err(|e| e.to_string())? + "\n";
            { let mut s = stdin.lock().await; s.write_all(line.as_bytes()).await.map_err(|e| e.to_string())?; s.flush().await.map_err(|e| e.to_string())?; }
            match tokio::time::timeout(std::time::Duration::from_secs(600), rx).await {
                Ok(Ok(res)) => res, Ok(Err(_)) => Err("Sidecar channel closed".to_string()), Err(_) => Err("Timeout".to_string()),
            }
        })
    }
    pub async fn kill(&self) { let mut c = self.child.lock().await; let _ = c.kill().await; }
}

pub async fn spawn(app_handle: tauri::AppHandle) -> Result<SidecarHandle, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let dir = exe.parent().ok_or("no exe dir")?;
    let candidates = [dir.join("vortex-sidecar"), dir.join("../lib/vortex-sidecar"), dir.join("../resources/vortex-sidecar"), PathBuf::from("src-tauri/binaries/vortex-sidecar-x86_64-unknown-linux-gnu")];
    let mut path = None;
    for c in candidates.iter() { if c.exists() { path = Some(c.clone()); break; } }
    let path = path.ok_or_else(|| "Sidecar binary not found".to_string())?;
    let mut child = tokio::process::Command::new(path).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::inherit()).spawn().map_err(|e| e.to_string())?;
    let stdin = child.stdin.take().ok_or("no stdin")?; let stdout = child.stdout.take().ok_or("no stdout")?;
    let pending: PendingMap = Arc::new(Mutex::new(HashMap::new()));
    let pending_clone = pending.clone(); let app_clone = app_handle.clone();
    tokio::spawn(async move {
        let mut lines = BufReader::new(stdout).lines();
        while let Ok(Some(line)) = lines.next_line().await {
            if line.trim().is_empty() { continue; }
            if let Ok(msg) = serde_json::from_str::<Value>(&line) {
                if let Some(id) = msg.get("id").and_then(|v| v.as_u64()) {
                    let res = if let Some(err) = msg.get("error") { Err(err.as_str().unwrap_or("unknown").to_string()) } else { Ok(msg.get("result").cloned().unwrap_or(Value::Null)) };
                    if let Some(tx) = pending_clone.lock().await.remove(&id) { let _ = tx.send(res); }
                } else if let Some(event) = msg.get("event").and_then(|v| v.as_str()) {
                    let _ = app_clone.emit(event, msg.get("data").cloned().unwrap_or(Value::Null));
                }
            }
        }
    });
    Ok(SidecarHandle { child: Arc::new(Mutex::new(child)), stdin: Arc::new(Mutex::new(stdin)), next_id: Arc::new(Mutex::new(0)), pending })
}