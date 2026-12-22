use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct PortBinding {
    #[serde(rename = "LocalPort")]
    pub local_port: u16,
    #[serde(rename = "Protocol")]
    pub protocol: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ProcessInfo {
    #[serde(rename = "PID")]
    pub pid: u32,
    #[serde(rename = "ProcessName")]
    pub process_name: String,
    #[serde(rename = "DisplayName")]
    pub display_name: String,
    #[serde(rename = "ProjectName")]
    pub project_name: Option<String>,
    #[serde(rename = "Details")]
    pub details: Option<String>,
    #[serde(rename = "CommandLine")]
    pub command_line: Option<String>,
    #[serde(rename = "Category")]
    pub category: String,
    #[serde(rename = "Cwd")]
    pub cwd: Option<String>,
    #[serde(rename = "ExePath")]
    pub exe_path: Option<String>,
    #[serde(rename = "MemoryMb")]
    pub memory_mb: u64,
    #[serde(rename = "CpuUsage")]
    pub cpu_usage: f32,
    #[serde(rename = "IsOrphan")]
    pub is_orphan: bool,
    #[serde(rename = "DiskReadKb")]
    pub disk_read_kb: u64,
    #[serde(rename = "DiskWrittenKb")]
    pub disk_written_kb: u64,
    #[serde(rename = "IconBase64")]
    pub icon_base64: Option<String>,
    #[serde(rename = "Ports")]
    pub ports: Vec<PortBinding>,
    #[serde(rename = "HasPort")]
    pub has_port: bool,
    #[serde(rename = "LocalPort")]
    pub local_port: Option<u16>,
    #[serde(rename = "Protocol")]
    pub protocol: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct PortInfo {
    #[serde(rename = "LocalPort")]
    pub local_port: u16,
    #[serde(rename = "PID")]
    pub pid: u32,
    #[serde(rename = "ProcessName")]
    pub process_name: String,
    #[serde(rename = "ProjectName")]
    pub project_name: Option<String>,
    #[serde(rename = "Details")]
    pub details: Option<String>,
    #[serde(rename = "CommandLine")]
    pub command_line: Option<String>,
    #[serde(rename = "Category")]
    pub category: String,
    #[serde(rename = "Cwd")]
    pub cwd: Option<String>,
    #[serde(rename = "MemoryMb")]
    pub memory_mb: u64,
    #[serde(rename = "CpuUsage")]
    pub cpu_usage: f32,
    #[serde(rename = "IsOrphan")]
    pub is_orphan: bool,
    #[serde(rename = "DiskReadKb")]
    pub disk_read_kb: u64,
    #[serde(rename = "DiskWrittenKb")]
    pub disk_written_kb: u64,
    #[serde(rename = "Protocol")]
    pub protocol: String,
    #[serde(rename = "IconBase64")]
    pub icon_base64: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct LockedProcessInfo {
    #[serde(rename = "PID")]
    pub pid: u32,
    #[serde(rename = "ProcessName")]
    pub process_name: String,
    #[serde(rename = "LockType")]
    pub lock_type: String, // "cwd" ou "handle"
    #[serde(rename = "Details")]
    pub details: Option<String>,
    #[serde(rename = "CommandLine")]
    pub command_line: Option<String>,
    #[serde(rename = "MemoryMb")]
    pub memory_mb: u64,
    #[serde(rename = "CpuUsage")]
    pub cpu_usage: f32,
    #[serde(rename = "IsSystem")]
    pub is_system: bool,
    #[serde(rename = "Cwd")]
    pub cwd: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ReleaseResult {
    pub success: bool,
    pub killed_count: u32,
    pub errors: Vec<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct KillResult {
    pub success: bool,
    pub error: Option<String>,
}
