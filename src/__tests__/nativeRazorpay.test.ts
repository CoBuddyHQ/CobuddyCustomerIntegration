import {completeNativeRazorpay} from '../services/nativeRazorpay';
import type {RazorpayOrder} from '../services/api/payment.api';

const mockOpen = jest.fn();
jest.mock('react-native-razorpay', () => ({default: {open: (...args: any[]) => mockOpen(...args)}}));

const order: RazorpayOrder = {orderId: 'order_test_1', amount: 199400, currency: 'INR', keyId: 'rzp_test_key', isTestMode: true};
const proof = {razorpay_order_id: order.orderId, razorpay_payment_id: 'pay_test_1', razorpay_signature: 'a'.repeat(64)};

beforeEach(() => {mockOpen.mockReset();});
it('uses exact backend order amount and verifies the native result before returning', async () => {
  mockOpen.mockResolvedValue(proof);
  const verify = jest.fn().mockResolvedValue({verified: true});
  expect(await completeNativeRazorpay(order, verify)).toEqual({verified: true});
  expect(mockOpen).toHaveBeenCalledWith(expect.objectContaining({order_id: order.orderId, key: 'rzp_test_key', amount: 199400, currency: 'INR', name: 'KoBuddy (TEST MODE)'}));
  expect(verify).toHaveBeenCalledWith(proof);
});
it('rejects unknown/mismatched key or invalid amount without launching SDK', async () => {
  const verify = jest.fn();
  await expect(completeNativeRazorpay({...order, keyId: 'rzp_live_key'}, verify)).rejects.toThrow(/invalid/);
  await expect(completeNativeRazorpay({...order, amount: 1.5}, verify)).rejects.toThrow(/invalid/);
  expect(mockOpen).not.toHaveBeenCalled();
  expect(verify).not.toHaveBeenCalled();
});
it('never verifies a cancelled, wrong-order or unsigned callback', async () => {
  const verify = jest.fn();
  mockOpen.mockRejectedValueOnce({code: 2});
  await expect(completeNativeRazorpay(order, verify)).rejects.toThrow(/Check payment status/i);
  mockOpen.mockResolvedValueOnce({...proof, razorpay_order_id: 'order_other'});
  await expect(completeNativeRazorpay(order, verify)).rejects.toThrow(/could not be verified/);
  mockOpen.mockResolvedValueOnce({...proof, razorpay_signature: ''});
  await expect(completeNativeRazorpay(order, verify)).rejects.toThrow(/could not be verified/);
  expect(verify).not.toHaveBeenCalled();
});
it('locks overlapping checkout and releases lock after verification error', async () => {
  let resolve!: (value: typeof proof) => void;
  mockOpen.mockImplementationOnce(() => new Promise(r => {resolve = r;}));
  const verify = jest.fn().mockRejectedValueOnce(new Error('server rejected'));
  const pending = completeNativeRazorpay(order, verify);
  await expect(completeNativeRazorpay(order, verify)).rejects.toThrow(/already in progress/);
  expect(mockOpen).toHaveBeenCalledTimes(1);
  resolve(proof);
  await expect(pending).rejects.toThrow('server rejected');
  mockOpen.mockResolvedValueOnce(proof);
  verify.mockResolvedValueOnce({ok: true});
  expect(await completeNativeRazorpay(order, verify)).toEqual({ok: true});
});
