param([int]$ApiPid=0,[string]$OutFile=".data/samples-$([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()).jsonl")
$ErrorActionPreference="Stop"
if (-not (Test-Path .data)) { New-Item -ItemType Directory .data | Out-Null }
if (Test-Path -LiteralPath $OutFile) { throw 'Choose a new sample file' }
$last=@{}
$clock=[Diagnostics.Stopwatch]::StartNew()
$prev=0
while($clock.Elapsed.TotalMinutes -lt 35){
 $procs=Get-Process chrome,node -ErrorAction SilentlyContinue
 $now=$clock.Elapsed.TotalSeconds
 $ram=Get-CimInstance Win32_PerfFormattedData_PerfOS_Memory
 $cpu=Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter "Name='_Total'"
 $gpu=Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUAdapterMemory|Sort-Object DedicatedUsage -Descending|Select-Object -First 1
 $eng=Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine -Filter "Name like '%engtype_3D'"|Where-Object {$_.Name.Contains($gpu.Name)}
 $row=[ordered]@{t=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds();cpu=$cpu.PercentProcessorTime;free=$ram.AvailableMBytes;pagesIn=$ram.PagesInputPersec;swap=(Get-CimInstance Win32_PageFileUsage|Measure-Object CurrentUsage -Sum).Sum;gpu3d=($eng|Measure-Object UtilizationPercentage -Sum).Sum;dedMB=[int]($gpu.DedicatedUsage/1MB);sharedMB=[int]($gpu.SharedUsage/1MB);mhz=(Get-CimInstance Win32_Processor).CurrentClockSpeed}
 foreach($k in 'chrome','api'){
 $a=@($procs|Where-Object {if($k -eq 'api'){$_.Id -eq $ApiPid}else{$_.Name -eq $k}})
  $sum=0
 foreach($p in $a){
   $value=$p.CPU
   if($null -eq $value){continue}
   if($last.ContainsKey($p.Id) -and $value -ge $last[$p.Id]){$sum+=$value-$last[$p.Id]}
   $last[$p.Id]=$value
 }
 $row[$k+'Cpu']=if($prev -and $a.Count){[math]::Round(100*$sum/($now-$prev)/[Environment]::ProcessorCount,1)}
 $row[$k+'MB']=if($a.Count){[int](($a|Measure-Object WorkingSet64 -Sum).Sum/1MB)}
 }
 $prev=$now
 $row|ConvertTo-Json -Compress|Add-Content $OutFile
 Start-Sleep -Seconds 4
}
