# Cài đặt kiem-tra (kiem-tra-may-tinh) trên Windows.
#
# Cách dùng nhanh (tự tải từ GitHub và cài toàn cục):
#   irm https://raw.githubusercontent.com/lamgameproz-sketch/kiem-tra-may-tinh/main/install.ps1 | iex
#
# Hoặc tải repo rồi chạy:
#   powershell -ExecutionPolicy Bypass -File .\install.ps1
#   powershell -ExecutionPolicy Bypass -File .\install.ps1 -Local   # cài từ thư mục hiện tại
param(
  [string]$Repo = 'lamgameproz-sketch/kiem-tra-may-tinh',
  [string]$Branch = 'main',
  [switch]$Local
)

$ErrorActionPreference = 'Stop'

function Write-Step([string]$Message) {
  Write-Host "==> $Message" -ForegroundColor Cyan
}

function Require-Command([string]$Name, [string]$Hint) {
  if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
    throw "Không tìm thấy '$Name'. $Hint"
  }
}

try {
  Require-Command 'node' 'Hãy cài Node.js >= 18 từ https://nodejs.org/ rồi chạy lại.'
  Require-Command 'npm' 'npm thường đi kèm Node.js. Hãy cài lại Node.js >= 18.'

  $nodeVersion = (& node -p "process.versions.node") -as [string]
  $major = [int]($nodeVersion.Split('.')[0])
  if ($major -lt 18) {
    throw "Cần Node.js >= 18 (đang có $nodeVersion). Hãy nâng cấp tại https://nodejs.org/."
  }
  Write-Step "Node.js $nodeVersion, npm $(& npm --version)"

  if ($Local) {
    if (-not (Test-Path -LiteralPath (Join-Path (Get-Location) 'package.json'))) {
      throw 'Không thấy package.json trong thư mục hiện tại. Hãy chạy script trong thư mục đã clone hoặc bỏ -Local.'
    }
    Write-Step 'Đang cài kiem-tra từ thư mục hiện tại...'
    & npm install -g .
  } else {
    $tarball = "https://github.com/$Repo/archive/refs/heads/$Branch.tar.gz"
    Write-Step "Đang tải và cài kiem-tra từ $tarball ..."
    & npm install -g $tarball
  }

  if ($LASTEXITCODE -ne 0) {
    throw "npm install thất bại (mã $LASTEXITCODE)."
  }

  $cmd = Get-Command 'kiem-tra' -ErrorAction SilentlyContinue
  if ($cmd) {
    Write-Host 'OK! Đã cài kiem-tra. Thử chạy: kiem-tra' -ForegroundColor Green
    & kiem-tra --version
  } else {
    $prefix = (& npm config get prefix) -as [string]
    Write-Host "Đã cài xong nhưng chưa thấy lệnh 'kiem-tra' trong PATH hiện tại." -ForegroundColor Yellow
    Write-Host "Thư mục npm toàn cục: $prefix" -ForegroundColor Yellow
    Write-Host 'Hãy mở terminal mới rồi chạy: kiem-tra' -ForegroundColor Yellow
  }
}
catch {
  Write-Host "LỖI: $($_.Exception.Message)" -ForegroundColor Red
  exit 1
}
