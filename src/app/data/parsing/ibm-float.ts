/**
 * Converts an IBM/System-370 hexadecimal floating-point number (as stored by SAS's XPORT
 * format) to a JS number. IBM format: 1 sign bit, 7-bit exponent (excess 64), 56-bit fraction
 * multiplied by a power of 16; IEEE-754 double: 1 sign bit, 11-bit exponent (excess 1023),
 * 52-bit fraction multiplied by a power of 2. Ported from the conversion in SAS's own
 * publication TS-140 ("RECORD LAYOUT OF A SAS VERSION 5 OR 6 DATA SET IN SAS TRANSPORT
 * (XPORT) FORMAT"), the same routine ReadStat's ieee.c credits.
 *
 * `bytes` must be exactly 8 bytes, big-endian (as stored on disk) — a SAS numeric field
 * narrower than 8 bytes (common storage-width optimization) should be right-padded with
 * zero bytes by the caller before calling this.
 */
export function ibmHexFloatToNumber(bytes: Uint8Array): number {
  if (bytes.length !== 8) throw new Error('ibmHexFloatToNumber requires exactly 8 bytes');

  const view = new DataView(bytes.buffer, bytes.byteOffset, 8);
  const xport1 = view.getUint32(0, false);
  const xport2 = view.getUint32(4, false);

  // +/-Infinity sentinel used by ReadStat's modified version of the TS-140 routine.
  if ((xport1 & 0x7fffffff) === 0x7fffffff && xport2 === 0xffffffff) {
    return xport1 & 0x80000000 ? -Infinity : Infinity;
  }

  if (xport1 === 0 && xport2 === 0) return 0;

  let ieee1 = xport1 & 0x00ffffff;
  let ieee2 = xport2;

  // The IBM fraction's leading hex digit was shifted so its top bit is 1 (the implicit "1"
  // digit); how far it was shifted (0-3 bits) tells us how to turn the base-16 IBM exponent
  // into a base-2 IEEE exponent and how to re-align the fraction bits.
  let shift: number;
  if (xport1 & 0x00800000) shift = 3;
  else if (xport1 & 0x00400000) shift = 2;
  else if (xport1 & 0x00200000) shift = 1;
  else shift = 0;

  if (shift) {
    ieee2 = ((xport2 >>> shift) | ((xport1 & 0x00000007) << (29 + (3 - shift)))) >>> 0;
    ieee1 = ieee1 >>> shift;
  }

  // Clear the bit immediately to the left of the (now-aligned) binary point; IEEE's implicit
  // leading "1" is represented by the exponent field alone, not stored in the fraction.
  ieee1 &= 0xffefffff;

  const ibmExponent = bytes[0] & 0x7f;
  const ieeeExponent = (ibmExponent - 65) * 4 + shift + 1023;
  ieee1 = (ieee1 | (ieeeExponent << 20) | (xport1 & 0x80000000)) >>> 0;

  const result = new DataView(new ArrayBuffer(8));
  result.setUint32(0, ieee1, false);
  result.setUint32(4, ieee2 >>> 0, false);
  return result.getFloat64(0, false);
}
