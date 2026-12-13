import { Alert, Linking, PermissionsAndroid, Platform } from 'react-native';
import { requestPickerPermission } from '../utils/mediaPicker';

const { PERMISSIONS, RESULTS } = PermissionsAndroid;

describe('Customer Android runtime media & camera permissions', () => {
  beforeEach(() => {
    jest.replaceProperty(Platform, 'OS', 'android');
    jest.spyOn(Platform, 'Version', 'get').mockReturnValue(34);
    jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(false);
    jest.spyOn(PermissionsAndroid, 'request').mockResolvedValue(RESULTS.DENIED);
    jest.spyOn(PermissionsAndroid, 'requestMultiple').mockResolvedValue({
      [PERMISSIONS.READ_MEDIA_IMAGES]: RESULTS.DENIED,
      [PERMISSIONS.READ_MEDIA_VIDEO]: RESULTS.DENIED,
    } as any);
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined as never);
  });

  afterEach(() => jest.restoreAllMocks());

  it('requests CAMERA only on camera mode and handles GRANT', async () => {
    jest.mocked(PermissionsAndroid.request).mockResolvedValueOnce(RESULTS.GRANTED);
    await expect(requestPickerPermission('camera')).resolves.toBe(true);
    expect(PermissionsAndroid.request).toHaveBeenCalledWith(
      PERMISSIONS.CAMERA,
      expect.any(Object),
    );
  });

  it('shows explanation Alert on temporary DENY without opening Settings', async () => {
    jest.mocked(PermissionsAndroid.request).mockResolvedValueOnce(RESULTS.DENIED);
    await expect(requestPickerPermission('gallery', 'photo')).resolves.toBe(false);
    expect(Alert.alert).toHaveBeenCalledWith(
      'Photos Permission Denied',
      expect.any(String),
      expect.any(Array),
    );
  });

  it('offers Open Settings Alert on permanent NEVER_ASK_AGAIN', async () => {
    jest.mocked(PermissionsAndroid.request).mockResolvedValueOnce(RESULTS.NEVER_ASK_AGAIN);
    await expect(requestPickerPermission('camera')).resolves.toBe(false);
    expect(Alert.alert).toHaveBeenCalledWith(
      'Permission Required',
      expect.stringContaining('Settings'),
      expect.arrayContaining([
        expect.objectContaining({ text: 'Open Settings' }),
      ]),
    );
  });

  it('accepts Android 14+ READ_MEDIA_VISUAL_USER_SELECTED limited access cleanly', async () => {
    jest.mocked(PermissionsAndroid.check).mockImplementation(async (perm: any) => {
      return perm === (PERMISSIONS as any).READ_MEDIA_VISUAL_USER_SELECTED;
    });
    await expect(requestPickerPermission('gallery', 'photo')).resolves.toBe(true);
    expect(PermissionsAndroid.request).not.toHaveBeenCalled();
  });
});
