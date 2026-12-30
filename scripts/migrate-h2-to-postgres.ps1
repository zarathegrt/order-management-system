param(
  [string]$DbUrl = $(if ($env:DB_URL) { $env:DB_URL } else { "jdbc:postgresql://localhost:5432/orderflow_db" }),
  [string]$DbUser = $(if ($env:DB_USERNAME) { $env:DB_USERNAME } else { "postgres" }),
  [string]$DbPassword = $env:DB_PASSWORD
)

if (-not $DbPassword) {
  Write-Error "DB_PASSWORD is not set. Set `$env:DB_PASSWORD before running this migration."
  exit 1
}

$root = Split-Path -Parent $PSScriptRoot
$h2DbPath = Join-Path $root "order-service\data\orderflow_db.mv.db"
if (-not (Test-Path $h2DbPath)) {
  Write-Error "H2 database file not found at $h2DbPath"
  exit 1
}

$h2Jar = Get-ChildItem "$env:USERPROFILE\.m2\repository\com\h2database\h2" -Recurse -Filter "h2-*.jar" -ErrorAction SilentlyContinue | Select-Object -First 1
$pgJar = Get-ChildItem "$env:USERPROFILE\.m2\repository\org\postgresql\postgresql" -Recurse -Filter "postgresql-*.jar" -ErrorAction SilentlyContinue | Select-Object -First 1

if (-not $h2Jar -or -not $pgJar) {
  Write-Error "Required JDBC jars not found in $env:USERPROFILE\.m2\repository. Run 'mvn dependency:resolve' in order-service first."
  exit 1
}

$h2Url = "jdbc:h2:file:" + ($h2DbPath -replace "\.mv\.db$", "") + ";MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;ACCESS_MODE_DATA=r"
$migratorJava = Join-Path $PSScriptRoot "H2ToPostgresMigrator.java"
$outDir = Join-Path $env:TEMP "orderflow-h2-migrator"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

javac -d $outDir $migratorJava
if ($LASTEXITCODE -ne 0) { exit 1 }

$cp = "$outDir;$($h2Jar.FullName);$($pgJar.FullName)"
java -cp $cp H2ToPostgresMigrator $h2Url $DbUrl $DbUser $DbPassword
exit $LASTEXITCODE
