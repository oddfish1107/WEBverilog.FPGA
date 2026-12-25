// WEBverilog.FPGA - Zero-Zadig Digilent Basys 3 (xc7a35tcpg236-1) FTDI D2XX MPSSE JTAG Flasher
// Compiles cleanly with built-in Windows .NET Framework 4 csc.exe (zero external dependencies):
//   C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe /nologo /platform:x64 /optimize+ /out:basys3-jtag.exe basys3-jtag.cs
//
// Talks directly to Windows ftd2xx.dll (Channel A = JTAG) while leaving Channel B (USB-UART COM port) untouched.

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace Basys3Jtag
{
    internal static class Ftd2xx
    {
        public const uint FT_OK = 0;
        public const uint FT_PURGE_RX = 1;
        public const uint FT_PURGE_TX = 2;

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
        public struct FT_DEVICE_LIST_INFO_NODE
        {
            public uint Flags;
            public uint Type;
            public uint ID;
            public uint LocId;
            [MarshalAs(UnmanagedType.ByValArray, SizeConst = 16)]
            public byte[] SerialNumber;
            [MarshalAs(UnmanagedType.ByValArray, SizeConst = 64)]
            public byte[] Description;
            public IntPtr ftHandle;

            public string GetSerial()
            {
                return ReadNullTerminatedAscii(SerialNumber);
            }

            public string GetDescription()
            {
                return ReadNullTerminatedAscii(Description);
            }
        }

        private static string ReadNullTerminatedAscii(byte[] raw)
        {
            if (raw == null) return string.Empty;
            int len = 0;
            while (len < raw.Length && raw[len] != 0) len++;
            return Encoding.ASCII.GetString(raw, 0, len).Trim();
        }

        [DllImport("ftd2xx.dll")]
        public static extern uint FT_CreateDeviceInfoList(out uint numDevs);

        [DllImport("ftd2xx.dll")]
        public static extern uint FT_GetDeviceInfoList(
            [Out] FT_DEVICE_LIST_INFO_NODE[] dest,
            ref uint numDevs);

        [DllImport("ftd2xx.dll")]
        public static extern uint FT_Open(int deviceNumber, out IntPtr ftHandle);

        [DllImport("ftd2xx.dll")]
        public static extern uint FT_Close(IntPtr ftHandle);

        [DllImport("ftd2xx.dll")]
        public static extern uint FT_ResetDevice(IntPtr ftHandle);

        [DllImport("ftd2xx.dll")]
        public static extern uint FT_SetUSBParameters(IntPtr ftHandle, uint inTransferSize, uint outTransferSize);

        [DllImport("ftd2xx.dll")]
        public static extern uint FT_SetChars(IntPtr ftHandle, byte eventCh, byte eventChEn, byte errorCh, byte errorChEn);

        [DllImport("ftd2xx.dll")]
        public static extern uint FT_SetTimeouts(IntPtr ftHandle, uint readTimeout, uint writeTimeout);

        [DllImport("ftd2xx.dll")]
        public static extern uint FT_SetLatencyTimer(IntPtr ftHandle, byte latency);

        [DllImport("ftd2xx.dll")]
        public static extern uint FT_SetBitMode(IntPtr ftHandle, byte mask, byte mode);

        [DllImport("ftd2xx.dll")]
        public static extern uint FT_Purge(IntPtr ftHandle, uint mask);

        [DllImport("ftd2xx.dll")]
        public static extern uint FT_GetQueueStatus(IntPtr ftHandle, out uint rxBytes);

        [DllImport("ftd2xx.dll")]
        public static extern uint FT_Write(IntPtr ftHandle, byte[] buffer, uint bytesToWrite, out uint bytesWritten);

        [DllImport("ftd2xx.dll")]
        public static extern uint FT_Read(IntPtr ftHandle, byte[] buffer, uint bytesToRead, out uint bytesReturned);
    }

    internal sealed class BitstreamInfo
    {
        public bool Valid;
        public string Error;
        public int SyncOffset;
        public int PayloadOffset;
        public int PayloadLength;
        public uint Idcode;
        public bool HasIdcode;
        public bool IsBasys3;
        public byte[] RawBytes;
    }

    internal sealed class MpsseJtag : IDisposable
    {
        // Xilinx 7-Series (Artix-7 xc7a35t) 6-bit JTAG IR opcodes
        public const byte IR_CFG_OUT = 0x04;
        public const byte IR_CFG_IN = 0x05;
        public const byte IR_IDCODE = 0x09;
        public const byte IR_JPROGRAM = 0x0B;
        public const byte IR_JSTART = 0x0C;
        public const byte IR_ISC_NOOP = 0x14;
        public const byte IR_BYPASS = 0x3F;
        public const uint XC7A35T_IDCODE_MASKED = 0x0362D093u;

        private IntPtr _handle = IntPtr.Zero;
        public string Serial { get; private set; }
        public string Description { get; private set; }
        public int DeviceIndex { get; private set; }
        public int EffectiveFreqHz { get; private set; }

        public struct CandidateDevice
        {
            public int Index;
            public uint Id;
            public uint Flags;
            public string Serial;
            public string Description;
            public int Priority;
        }

        public static List<CandidateDevice> EnumerateCandidates()
        {
            var result = new List<CandidateDevice>();
            uint count;
            uint st = Ftd2xx.FT_CreateDeviceInfoList(out count);
            if (st != Ftd2xx.FT_OK || count == 0) return result;

            var nodes = new Ftd2xx.FT_DEVICE_LIST_INFO_NODE[count];
            st = Ftd2xx.FT_GetDeviceInfoList(nodes, ref count);
            if (st != Ftd2xx.FT_OK) return result;

            for (int i = 0; i < (int)count; i++)
            {
                string desc = nodes[i].GetDescription();
                string ser = nodes[i].GetSerial();
                uint id = nodes[i].ID;
                bool isDigilent = desc.IndexOf("Digilent", StringComparison.OrdinalIgnoreCase) >= 0;
                bool isChannelA = desc.EndsWith(" A", StringComparison.OrdinalIgnoreCase) ||
                                  ser.EndsWith("A", StringComparison.OrdinalIgnoreCase);
                bool isChannelB = desc.EndsWith(" B", StringComparison.OrdinalIgnoreCase) ||
                                  ser.EndsWith("B", StringComparison.OrdinalIgnoreCase);
                bool isFt2232 = id == 0x04036010u || id == 0x04036014u || id == 0x04036011u;

                // Never touch Channel B (Basys 3 USB-UART COM port)
                if (isChannelB && !isChannelA) continue;
                if (!isDigilent && !isFt2232) continue;

                int prio = 0;
                if (isDigilent) prio += 100;
                if (isChannelA) prio += 50;
                if (id == 0x04036010u) prio += 20;
                if ((nodes[i].Flags & 0x1u) == 0) prio += 10; // not already opened

                result.Add(new CandidateDevice
                {
                    Index = i,
                    Id = id,
                    Flags = nodes[i].Flags,
                    Serial = ser,
                    Description = desc,
                    Priority = prio
                });
            }

            result.Sort((a, b) => b.Priority.CompareTo(a.Priority));
            return result;
        }

        public void Open(CandidateDevice dev, int freqHz)
        {
            uint st = Ftd2xx.FT_Open(dev.Index, out _handle);
            if (st != Ftd2xx.FT_OK || _handle == IntPtr.Zero)
            {
                throw new InvalidOperationException("FT_Open(" + dev.Index + ") failed with status " + st +
                    " (is another tool such as Vivado Hardware Manager holding the cable open?)");
            }

            DeviceIndex = dev.Index;
            Serial = dev.Serial;
            Description = dev.Description;

            ConfigureMpsse(freqHz);
        }

        private void ConfigureMpsse(int requestedFreqHz)
        {
            int freq = Math.Max(100000, Math.Min(requestedFreqHz, 30000000));
            // 60 MHz master clock (divide-by-5 disabled): TCK = 60,000,000 / ((1 + div) * 2)
            int div = (int)Math.Ceiling(30000000.0 / freq) - 1;
            if (div < 0) div = 0;
            if (div > 0xFFFF) div = 0xFFFF;
            EffectiveFreqHz = 30000000 / (div + 1);

            Check(Ftd2xx.FT_ResetDevice(_handle), "FT_ResetDevice");
            Check(Ftd2xx.FT_SetUSBParameters(_handle, 65536, 65536), "FT_SetUSBParameters");
            Check(Ftd2xx.FT_SetChars(_handle, 0, 0, 0, 0), "FT_SetChars");
            Check(Ftd2xx.FT_SetTimeouts(_handle, 2000, 5000), "FT_SetTimeouts");
            Check(Ftd2xx.FT_SetLatencyTimer(_handle, 2), "FT_SetLatencyTimer");
            Check(Ftd2xx.FT_SetBitMode(_handle, 0x00, 0x00), "FT_SetBitMode(Reset)");
            Thread.Sleep(15);
            Check(Ftd2xx.FT_SetBitMode(_handle, 0x00, 0x02), "FT_SetBitMode(MPSSE)");
            Thread.Sleep(15);
            Check(Ftd2xx.FT_Purge(_handle, Ftd2xx.FT_PURGE_RX | Ftd2xx.FT_PURGE_TX), "FT_Purge");

            // Sync MPSSE command processor with bad-command echo test (0xAA -> 0xFA 0xAA)
            WriteBytes(new byte[] { 0xAA, 0x87 });
            byte[] sync = ReadBytes(2, 500);
            if (sync.Length < 2 || sync[0] != 0xFA || sync[1] != 0xAA)
            {
                Ftd2xx.FT_Purge(_handle, Ftd2xx.FT_PURGE_RX | Ftd2xx.FT_PURGE_TX);
            }

            // Configure Digilent Basys 3 / SMT2 FT2232H Channel A pins:
            //   ADBUS0 = TCK (out, 0), ADBUS1 = TDI (out, 0), ADBUS2 = TDO (in), ADBUS3 = TMS (out, 1)
            //   ADBUS7 = JTAG OE (out, 1) -> low val=0x88, dir=0x8B
            //   ACBUS  = Digilent SMT2/Basys 3 layout -> high val=0x20, dir=0x3F
            byte[] initCmds = new byte[]
            {
                0x8A, // Disable clock divide by 5 (60 MHz master)
                0x97, // Turn off adaptive clocking
                0x8D, // Disable 3-phase clocking
                0x86, (byte)(div & 0xFF), (byte)((div >> 8) & 0xFF),
                0x85, // Disable internal loopback
                0x80, 0x88, 0x8B,
                0x82, 0x20, 0x3F
            };
            WriteBytes(initCmds);
            Thread.Sleep(10);
        }

        private static void Check(uint status, string op)
        {
            if (status != Ftd2xx.FT_OK)
            {
                throw new InvalidOperationException(op + " failed (FT_STATUS=" + status + ")");
            }
        }

        public void WriteBytes(byte[] data, int offset, int length)
        {
            int pos = offset;
            int remaining = length;
            byte[] slice = null;
            while (remaining > 0)
            {
                int chunk = Math.Min(remaining, 16384);
                byte[] toSend;
                if (pos == 0 && chunk == data.Length)
                {
                    toSend = data;
                }
                else
                {
                    if (slice == null || slice.Length < chunk) slice = new byte[chunk];
                    Buffer.BlockCopy(data, pos, slice, 0, chunk);
                    toSend = slice;
                }

                uint written;
                uint st = Ftd2xx.FT_Write(_handle, toSend, (uint)chunk, out written);
                if (st != Ftd2xx.FT_OK || written == 0)
                {
                    throw new InvalidOperationException("FT_Write failed (status=" + st + ", written=" + written + ")");
                }
                pos += (int)written;
                remaining -= (int)written;
            }
        }

        public void WriteBytes(byte[] data)
        {
            WriteBytes(data, 0, data.Length);
        }

        public byte[] ReadBytes(int count, int timeoutMs)
        {
            byte[] outBuf = new byte[count];
            int gotTotal = 0;
            var sw = Stopwatch.StartNew();
            byte[] tmp = new byte[Math.Min(count, 4096)];

            while (gotTotal < count && sw.ElapsedMilliseconds < timeoutMs)
            {
                uint rxQueue;
                uint st = Ftd2xx.FT_GetQueueStatus(_handle, out rxQueue);
                if (st != Ftd2xx.FT_OK)
                {
                    throw new InvalidOperationException("FT_GetQueueStatus failed (status=" + st + ")");
                }

                if (rxQueue > 0)
                {
                    int want = Math.Min(count - gotTotal, (int)Math.Min(rxQueue, (uint)tmp.Length));
                    uint got;
                    st = Ftd2xx.FT_Read(_handle, tmp, (uint)want, out got);
                    if (st != Ftd2xx.FT_OK)
                    {
                        throw new InvalidOperationException("FT_Read failed (status=" + st + ")");
                    }
                    Buffer.BlockCopy(tmp, 0, outBuf, gotTotal, (int)got);
                    gotTotal += (int)got;
                }
                else
                {
                    Thread.Sleep(1);
                }
            }

            if (gotTotal == count) return outBuf;
            byte[] partial = new byte[gotTotal];
            Buffer.BlockCopy(outBuf, 0, partial, 0, gotTotal);
            return partial;
        }

        public void ResetToIdle()
        {
            // 6 clocks TMS=1 (Test-Logic-Reset) + 1 clock TMS=0 (Run-Test/Idle)
            WriteBytes(new byte[]
            {
                0x4B, 0x05, 0x3F,
                0x4B, 0x00, 0x00
            });
        }

        public void ResetToTlr()
        {
            WriteBytes(new byte[] { 0x4B, 0x05, 0x3F });
        }

        public uint ReadIdcode()
        {
            // Reset TAP -> loads IDCODE into DR automatically on Artix-7
            // Then Run-Test/Idle (0) -> Select-DR (1) -> Capture-DR (0) -> Shift-DR (0)
            // Read 4 bytes LSB-first (0x2C, 0x03, 0x00), then Exit1-DR -> Update-DR -> Idle
            WriteBytes(new byte[]
            {
                0x4B, 0x05, 0x3F, // 6x TMS=1 -> TLR
                0x4B, 0x03, 0x02, // TMS=0,1,0,0 -> Idle -> SelDR -> CapDR -> ShiftDR
                0x2C, 0x03, 0x00, // Clock 4 bytes IN on +ve edge, LSB first
                0x4B, 0x02, 0x03, // TMS=1,1,0 -> Exit1-DR -> Update-DR -> Idle
                0x87              // Send Immediate
            });

            byte[] raw = ReadBytes(4, 1000);
            if (raw.Length < 4)
            {
                throw new InvalidOperationException("Timed out reading JTAG IDCODE (got " + raw.Length + " bytes)");
            }
            return (uint)(raw[0] | (raw[1] << 8) | (raw[2] << 16) | (raw[3] << 24));
        }

        /// <summary>
        /// Shifts a 6-bit instruction into the Xilinx 7-Series IR (from Run-Test/Idle) and returns the 6-bit captured IR status.
        /// Captured IR status bits (UG470): bit4 = INIT_B, bit5 = DONE.
        /// </summary>
        public byte ShiftIr6(byte opcode)
        {
            byte low5 = (byte)(opcode & 0x1F);
            byte msbBit = (byte)((opcode >> 5) & 0x01);
            byte lastTmsCmd = (byte)((msbBit != 0 ? 0x80 : 0x00) | 0x01); // 1 clock: TMS=1 (Exit1-IR), TDI=msbBit

            WriteBytes(new byte[]
            {
                // From Run-Test/Idle -> Select-DR(1) -> Select-IR(1) -> Capture-IR(0) -> Shift-IR(0): 0b0011 = 0x03
                0x4B, 0x03, 0x03,
                // Shift 5 bits LSB-first out on -ve edge & in on +ve edge: 0x3B, len=4 (5 bits), data=low5
                0x3B, 0x04, low5,
                // Shift 6th bit with TMS=1 & read TDO: 0x6B, len=0 (1 clock), byte=lastTmsCmd
                0x6B, 0x00, lastTmsCmd,
                // From Exit1-IR -> Update-IR(1) -> Run-Test/Idle(0): 0b01 = 0x01, 2 clocks
                0x4B, 0x01, 0x01,
                0x87
            });

            byte[] cap = ReadBytes(2, 1000);
            if (cap.Length < 2)
            {
                throw new InvalidOperationException("Timed out capturing IR status (got " + cap.Length + " bytes)");
            }

            // FTDI LSB-first bit reads place bits into the upper bits of the returned byte:
            //   5-bit read (0x3B, len=4) -> bits [4:0] are in cap[0] >> 3
            //   1-bit read (0x6B, len=0) -> bit 5 is in cap[1] >> 7
            int statusLow5 = (cap[0] >> 3) & 0x1F;
            int statusBit5 = (cap[1] >> 7) & 0x01;
            return (byte)(statusLow5 | (statusBit5 << 5));
        }

        public void RunTestIdleClocks(int cycles)
        {
            int byteClocks = Math.Max(1, (cycles + 7) / 8);
            while (byteClocks > 0)
            {
                int chunk = Math.Min(byteClocks, 65536);
                int lenMinus1 = chunk - 1;
                WriteBytes(new byte[]
                {
                    0x8F,
                    (byte)(lenMinus1 & 0xFF),
                    (byte)((lenMinus1 >> 8) & 0xFF)
                });
                byteClocks -= chunk;
            }
        }

        public void ShiftCfgInPayload(byte[] payload, int offset, int length)
        {
            if (length < 2)
            {
                throw new InvalidOperationException("Bitstream payload is too small.");
            }

            // Move from Run-Test/Idle -> Select-DR(1) -> Capture-DR(0) -> Shift-DR(0): 0b001 = 0x01, 3 clocks
            WriteBytes(new byte[] { 0x4B, 0x02, 0x01 });

            // Stream bytes [0 .. length - 2] MSB-first on -ve edge (MPSSE 0x11)
            const int MAX_CHUNK = 16384;
            byte[] packet = new byte[3 + MAX_CHUNK];
            int pos = offset;
            int bodyRemaining = length - 1;

            while (bodyRemaining > 0)
            {
                int chunk = Math.Min(bodyRemaining, MAX_CHUNK);
                int lenMinus1 = chunk - 1;
                packet[0] = 0x11; // Clock Data Bytes Out on -ve edge, MSB first, no read
                packet[1] = (byte)(lenMinus1 & 0xFF);
                packet[2] = (byte)((lenMinus1 >> 8) & 0xFF);
                Buffer.BlockCopy(payload, pos, packet, 3, chunk);
                WriteBytes(packet, 0, 3 + chunk);
                pos += chunk;
                bodyRemaining -= chunk;
            }

            // Final byte: shift top 7 bits MSB-first (TMS=0), then final bit (LSB) with TMS=1 -> Exit1-DR
            byte lastByte = payload[offset + length - 1];
            byte lastBit = (byte)(lastByte & 0x01);
            byte tmsLast = (byte)((lastBit != 0 ? 0x80 : 0x00) | 0x01);

            WriteBytes(new byte[]
            {
                0x13, 0x06, lastByte, // 7 bits MSB-first (bits 7..1) on -ve edge, TMS=0
                0x4B, 0x00, tmsLast,  // 1 bit (bit 0) on TDI with TMS=1 -> Exit1-DR
                0x4B, 0x01, 0x01      // Exit1-DR -> Update-DR(1) -> Run-Test/Idle(0)
            });
        }

        public void Dispose()
        {
            if (_handle != IntPtr.Zero)
            {
                try
                {
                    Ftd2xx.FT_SetBitMode(_handle, 0x00, 0x00);
                }
                catch { }
                try
                {
                    Ftd2xx.FT_Close(_handle);
                }
                catch { }
                _handle = IntPtr.Zero;
            }
        }
    }

    internal static class Program
    {
        private static string JsonEscape(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            var sb = new StringBuilder(s.Length + 8);
            foreach (char c in s)
            {
                switch (c)
                {
                    case '\\': sb.Append("\\\\"); break;
                    case '"': sb.Append("\\\""); break;
                    case '\r': sb.Append("\\r"); break;
                    case '\n': sb.Append("\\n"); break;
                    case '\t': sb.Append("\\t"); break;
                    default:
                        if (c < 0x20) sb.Append("\\u").Append(((int)c).ToString("x4", CultureInfo.InvariantCulture));
                        else sb.Append(c);
                        break;
                }
            }
            return sb.ToString();
        }

        private static string FormatIdcode(uint id)
        {
            return "0x" + id.ToString("X8", CultureInfo.InvariantCulture);
        }

        private static BitstreamInfo ParseBitstream(string filePath)
        {
            var info = new BitstreamInfo();
            if (!File.Exists(filePath))
            {
                info.Error = "Bitstream file not found: " + filePath;
                return info;
            }

            byte[] buf = File.ReadAllBytes(filePath);
            info.RawBytes = buf;
            if (buf.Length < 64)
            {
                info.Error = "Bitstream file is too small (" + buf.Length + " bytes).";
                return info;
            }

            // Find Xilinx 7-Series sync word 0xAA 0x99 0x55 0x66
            int syncIdx = -1;
            for (int i = 0; i <= buf.Length - 4; i++)
            {
                if (buf[i] == 0xAA && buf[i + 1] == 0x99 && buf[i + 2] == 0x55 && buf[i + 3] == 0x66)
                {
                    syncIdx = i;
                    break;
                }
            }
            if (syncIdx < 0)
            {
                info.Error = "Missing Xilinx 7-Series sync word 0xAA995566.";
                return info;
            }

            // Locate start of raw payload (parse Xilinx .bit header 'e' section if present, else scan back over 0xFF dummy words)
            int payloadOffset = 0;
            int payloadLen = buf.Length;
            bool parsedHeader = false;
            if (buf.Length > 16 && buf[0] == 0x00 && buf[1] == 0x09)
            {
                int pos = 2 + ((buf[0] << 8) | buf[1]);
                if (pos + 2 <= buf.Length)
                {
                    int bLen = (buf[pos] << 8) | buf[pos + 1];
                    pos += 2 + bLen;
                    while (pos + 5 <= buf.Length && pos <= syncIdx)
                    {
                        byte key = buf[pos++];
                        if (key == (byte)'e')
                        {
                            uint dataLen = ((uint)buf[pos] << 24) | ((uint)buf[pos + 1] << 16) | ((uint)buf[pos + 2] << 8) | buf[pos + 3];
                            pos += 4;
                            if (pos <= syncIdx && pos + (int)dataLen <= buf.Length)
                            {
                                payloadOffset = pos;
                                payloadLen = (int)dataLen;
                                parsedHeader = true;
                            }
                            break;
                        }
                        int fieldLen = (buf[pos] << 8) | buf[pos + 1];
                        pos += 2 + fieldLen;
                    }
                }
            }

            if (!parsedHeader)
            {
                // Raw .bin or non-standard header: back up to include bus width sync & leading 0xFF dummy words
                int start = syncIdx;
                while (start > 0 && start > syncIdx - 128)
                {
                    byte prev = buf[start - 1];
                    if (prev == 0xFF || prev == 0x00 || prev == 0xBB || prev == 0x11 || prev == 0x22 || prev == 0x44)
                    {
                        start--;
                    }
                    else
                    {
                        break;
                    }
                }
                payloadOffset = start;
                payloadLen = buf.Length - start;
            }

            // Parse Type-1 write to IDCODE register (0x0C) after sync word
            for (int pos = syncIdx + 4; pos + 4 <= buf.Length;)
            {
                uint word = ((uint)buf[pos] << 24) | ((uint)buf[pos + 1] << 16) | ((uint)buf[pos + 2] << 8) | buf[pos + 3];
                pos += 4;
                uint pktType = (word >> 29) & 0x7u;
                if (pktType == 1u)
                {
                    uint opcode = (word >> 27) & 0x3u;
                    uint reg = (word >> 13) & 0x1Fu;
                    int count = (int)(word & 0x7FFu);
                    if (opcode == 2u && reg == 0x0Cu && count == 1 && pos + 4 <= buf.Length)
                    {
                        info.Idcode = ((uint)buf[pos] << 24) | ((uint)buf[pos + 1] << 16) | ((uint)buf[pos + 2] << 8) | buf[pos + 3];
                        info.HasIdcode = true;
                        break;
                    }
                    pos += count * 4;
                }
                else if (pktType == 2u)
                {
                    int count = (int)(word & 0x07FFFFFFu);
                    pos += count * 4;
                }
            }

            info.Valid = true;
            info.SyncOffset = syncIdx;
            info.PayloadOffset = payloadOffset;
            info.PayloadLength = payloadLen;
            info.IsBasys3 = info.HasIdcode && ((info.Idcode & 0x0FFFFFFFu) == MpsseJtag.XC7A35T_IDCODE_MASKED);
            return info;
        }

        private static int RunSelfTest(string bitPath)
        {
            var info = ParseBitstream(bitPath);
            if (!info.Valid)
            {
                Console.WriteLine("{\"ok\":false,\"error\":\"" + JsonEscape(info.Error) + "\"}");
                return 1;
            }
            Console.WriteLine(
                "{\"ok\":true,\"idcode\":\"" + (info.HasIdcode ? FormatIdcode(info.Idcode) : "") +
                "\",\"isBasys3\":" + (info.IsBasys3 ? "true" : "false") +
                ",\"syncOffset\":" + info.SyncOffset +
                ",\"payloadOffset\":" + info.PayloadOffset +
                ",\"payloadBytes\":" + info.PayloadLength + "}");
            return info.IsBasys3 ? 0 : 1;
        }

        private static int RunDetect()
        {
            List<MpsseJtag.CandidateDevice> candidates;
            try
            {
                candidates = MpsseJtag.EnumerateCandidates();
            }
            catch (DllNotFoundException)
            {
                Console.WriteLine("{\"ok\":true,\"detected\":false,\"error\":\"ftd2xx.dll not found on system.\"}");
                return 1;
            }
            catch (Exception ex)
            {
                Console.WriteLine("{\"ok\":true,\"detected\":false,\"error\":\"" + JsonEscape(ex.Message) + "\"}");
                return 1;
            }

            string lastErr = "No Digilent FTDI D2XX device found.";
            foreach (var cand in candidates)
            {
                try
                {
                    using (var jtag = new MpsseJtag())
                    {
                        jtag.Open(cand, 3000000);
                        uint idcode = jtag.ReadIdcode();
                        jtag.ResetToTlr();
                        if ((idcode & 0x0FFFFFFFu) == MpsseJtag.XC7A35T_IDCODE_MASKED)
                        {
                            Console.WriteLine(
                                "{\"ok\":true,\"detected\":true,\"driver\":\"ftd2xx\",\"idcode\":\"" + FormatIdcode(idcode) +
                                "\",\"serial\":\"" + JsonEscape(cand.Serial) +
                                "\",\"description\":\"" + JsonEscape(cand.Description) + "\"}");
                            return 0;
                        }
                        lastErr = "FTDI device " + cand.Description + " responded with IDCODE " + FormatIdcode(idcode) + " (expected xc7a35t 0x0362D093).";
                    }
                }
                catch (Exception ex)
                {
                    lastErr = cand.Description + ": " + ex.Message;
                }
            }

            Console.WriteLine("{\"ok\":true,\"detected\":false,\"error\":\"" + JsonEscape(lastErr) + "\"}");
            return 1;
        }

        private static int RunFlash(string bitPath, int freqHz)
        {
            var sw = Stopwatch.StartNew();
            var info = ParseBitstream(bitPath);
            if (!info.Valid)
            {
                Console.WriteLine("{\"ok\":false,\"error\":\"" + JsonEscape(info.Error) + "\"}");
                return 1;
            }

            List<MpsseJtag.CandidateDevice> candidates;
            try
            {
                candidates = MpsseJtag.EnumerateCandidates();
            }
            catch (DllNotFoundException)
            {
                Console.WriteLine("{\"ok\":false,\"error\":\"ftd2xx.dll not found on this Windows installation.\"}");
                return 1;
            }

            if (candidates.Count == 0)
            {
                Console.WriteLine("{\"ok\":false,\"error\":\"No Digilent FTDI D2XX JTAG interface found. Check USB cable (J4) and board power switch.\"}");
                return 1;
            }

            string lastErr = "No Digilent Basys 3 (xc7a35t) detected on FTDI D2XX.";
            foreach (var cand in candidates)
            {
                try
                {
                    using (var jtag = new MpsseJtag())
                    {
                        Console.WriteLine("Opening FTDI D2XX [" + cand.Index + "] " + cand.Description + " (S/N " + cand.Serial + ")...");
                        jtag.Open(cand, freqHz);

                        uint idcode = jtag.ReadIdcode();
                        Console.WriteLine("Detected JTAG IDCODE: " + FormatIdcode(idcode) + " @ " + (jtag.EffectiveFreqHz / 1000000.0).ToString("0.##", CultureInfo.InvariantCulture) + " MHz");

                        if ((idcode & 0x0FFFFFFFu) != MpsseJtag.XC7A35T_IDCODE_MASKED)
                        {
                            if (idcode == 0xFFFFFFFFu || idcode == 0x00000000u)
                            {
                                lastErr = "JTAG TDO returned " + FormatIdcode(idcode) + " — ensure Basys 3 power switch is ON and JP1 jumper is on JTAG.";
                            }
                            else
                            {
                                lastErr = "Unexpected FPGA IDCODE " + FormatIdcode(idcode) + " (expected Basys 3 xc7a35t 0x0362D093).";
                            }
                            continue;
                        }

                        // Step 1: Clear configuration memory via JPROGRAM
                        Console.WriteLine("Issuing JPROGRAM (clearing Artix-7 SRAM)...");
                        jtag.ResetToIdle();
                        jtag.ShiftIr6(MpsseJtag.IR_JPROGRAM);
                        jtag.RunTestIdleClocks(10000);

                        // Wait for INIT_B (IR capture bit 4) to go HIGH (housekeeping done)
                        bool initB = false;
                        for (int attempt = 0; attempt < 30; attempt++)
                        {
                            Thread.Sleep(10);
                            byte irStat = jtag.ShiftIr6(MpsseJtag.IR_ISC_NOOP);
                            if ((irStat & 0x10) != 0)
                            {
                                initB = true;
                                break;
                            }
                        }
                        if (!initB)
                        {
                            throw new InvalidOperationException("FPGA INIT_B did not assert HIGH after JPROGRAM. Check board power and JP1=JTAG.");
                        }

                        // Step 2: Load CFG_IN and stream full raw Artix-7 bitstream
                        Console.WriteLine("Streaming " + info.PayloadLength + " bitstream bytes via CFG_IN...");
                        jtag.ShiftIr6(MpsseJtag.IR_CFG_IN);
                        jtag.ShiftCfgInPayload(info.RawBytes, info.PayloadOffset, info.PayloadLength);

                        // Step 3: Issue JSTART + startup clocks in Run-Test/Idle
                        Console.WriteLine("Issuing JSTART and clocking startup sequence...");
                        jtag.ShiftIr6(MpsseJtag.IR_JSTART);
                        jtag.RunTestIdleClocks(4000);

                        // Step 4: Verify DONE (IR capture bit 5)
                        bool done = false;
                        byte finalIr = 0;
                        for (int attempt = 0; attempt < 10; attempt++)
                        {
                            finalIr = jtag.ShiftIr6(MpsseJtag.IR_BYPASS);
                            if ((finalIr & 0x20) != 0)
                            {
                                done = true;
                                break;
                            }
                            jtag.RunTestIdleClocks(1000);
                            Thread.Sleep(5);
                        }

                        jtag.ResetToTlr();
                        sw.Stop();

                        if (!done)
                        {
                            Console.WriteLine(
                                "{\"ok\":false,\"idcode\":\"" + FormatIdcode(idcode) +
                                "\",\"done\":false,\"initB\":" + (initB ? "true" : "false") +
                                ",\"irStatus\":\"0x" + finalIr.ToString("X2", CultureInfo.InvariantCulture) +
                                "\",\"bytes\":" + info.PayloadLength +
                                ",\"durationMs\":" + sw.ElapsedMilliseconds +
                                ",\"error\":\"Bitstream transferred, but FPGA DONE stayed LOW (possible CRC/IDCODE mismatch or JP1 mode).\"}");
                            return 1;
                        }

                        Console.WriteLine("SUCCESS: Basys 3 DONE=HIGH in " + sw.ElapsedMilliseconds + " ms!");
                        Console.WriteLine(
                            "{\"ok\":true,\"idcode\":\"" + FormatIdcode(idcode) +
                            "\",\"done\":true,\"initB\":true,\"driver\":\"ftd2xx\",\"serial\":\"" + JsonEscape(cand.Serial) +
                            "\",\"bytes\":" + info.PayloadLength +
                            ",\"freqHz\":" + jtag.EffectiveFreqHz +
                            ",\"durationMs\":" + sw.ElapsedMilliseconds + "}");
                        return 0;
                    }
                }
                catch (Exception ex)
                {
                    lastErr = cand.Description + ": " + ex.Message;
                }
            }

            Console.WriteLine("{\"ok\":false,\"error\":\"" + JsonEscape(lastErr) + "\"}");
            return 1;
        }

        public static int Main(string[] args)
        {
            if (args.Length == 0)
            {
                Console.Error.WriteLine("Usage: basys3-jtag.exe --detect [--json] | --flash <file.bit> [--freq 6000000] | --self-test <file.bit>");
                return 2;
            }

            bool detect = false;
            string flashPath = null;
            string selfTestPath = null;
            int freqHz = 6000000;

            for (int i = 0; i < args.Length; i++)
            {
                string a = args[i];
                if (a == "--detect") detect = true;
                else if (a == "--flash" && i + 1 < args.Length) flashPath = args[++i];
                else if (a == "--self-test" && i + 1 < args.Length) selfTestPath = args[++i];
                else if (a == "--freq" && i + 1 < args.Length)
                {
                    int parsed;
                    if (int.TryParse(args[++i], NumberStyles.Integer, CultureInfo.InvariantCulture, out parsed) && parsed > 0)
                    {
                        freqHz = parsed;
                    }
                }
            }

            if (detect) return RunDetect();
            if (!string.IsNullOrEmpty(selfTestPath)) return RunSelfTest(selfTestPath);
            if (!string.IsNullOrEmpty(flashPath)) return RunFlash(flashPath, freqHz);

            Console.Error.WriteLine("Invalid arguments.");
            return 2;
        }
    }
}
