# Cai dat kiem-tra (kiem-tra-may-tinh) tren Windows.
#
# Cach dung nhanh (tu tai tu GitHub va cai toan cuc):
#   irm https://raw.githubusercontent.com/lamgameproz-sketch/kiem-tra-may-tinh/main/install.ps1 | iex
#
# Hoac tai repo roi chay:
#   powershell -ExecutionPolicy Bypass -File .\install.ps1
#   powershell -ExecutionPolicy Bypass -File .\install.ps1 -Local   # cai tu thu muc hien tai
#
# Luu y: tep nay co tinh viet khong dau (ASCII, khong BOM) de chay on dinh
# voi ca Windows PowerShell 5.1 lan PowerShell 7 khi dung `irm ... | iex`.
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
    throw "Khong tim thay '$Name'. $Hint"
  }
}

try {
  Require-Command 'node' 'Hay cai Node.js >= 18 tu https://nodejs.org/ roi chay lai.'
  Require-Command 'npm' 'npm thuong di kem Node.js. Hay cai lai Node.js >= 18.'

  $nodeVersion = (& node -p "process.versions.node") -as [string]
  $major = [int]($nodeVersion.Split('.')[0])
  if ($major -lt 18) {
    throw "Can Node.js >= 18 (dang co $nodeVersion). Hay nang cap tai https://nodejs.org/."
  }
  Write-Step "Node.js $nodeVersion, npm $(& npm --version)"

  if ($Local) {
    if (-not (Test-Path -LiteralPath (Join-Path (Get-Location) 'package.json'))) {
      throw 'Khong thay package.json trong thu muc hien tai. Hay chay script trong thu muc da clone hoac bo -Local.'
    }
    Write-Step 'Dang cai kiem-tra tu thu muc hien tai...'
    & npm install -g .
  } else {
    $tarball = "https://github.com/$Repo/archive/refs/heads/$Branch.tar.gz"
    Write-Step "Dang tai va cai kiem-tra tu $tarball ..."
    & npm install -g $tarball
  }

  if ($LASTEXITCODE -ne 0) {
    throw "npm install that bai (ma $LASTEXITCODE)."
  }

  $cmd = Get-Command 'kiem-tra' -ErrorAction SilentlyContinue
  if ($cmd) {
    Write-Host 'OK! Da cai kiem-tra. Thu chay: kiem-tra' -ForegroundColor Green
    & kiem-tra --version
  } else {
    $prefix = (& npm config get prefix) -as [string]
    Write-Host "Da cai xong nhung chua thay lenh 'kiem-tra' trong PATH hien tai." -ForegroundColor Yellow
    Write-Host "Thu muc npm toan cuc: $prefix" -ForegroundColor Yellow
    Write-Host 'Hay mo terminal moi roi chay: kiem-tra' -ForegroundColor Yellow
  }
}
catch {
  Write-Host "LOI: $($_.Exception.Message)" -ForegroundColor Red
  # Khong dung `exit 1` de tranh dong cua so PowerShell khi chay qua `irm | iex`.
  # Nem loi giup `-File` tra ma thoat 1 va van giu phien terminal dang mo.
  throw
}
