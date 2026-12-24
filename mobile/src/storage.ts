import AsyncStorage from '@react-native-async-storage/async-storage';

const PREFIX = 'prismart:';

export const storage = {
  get: (key: string) => AsyncStorage.getItem(PREFIX + key),
  set: (key: string, value: string) => AsyncStorage.setItem(PREFIX + key, value),
  remove: (key: string) => AsyncStorage.removeItem(PREFIX + key),
};

/** The list kept on this phone while there is no server to share it through. */
export const LOCAL_LIST = 'list:local';
/** What was bought with that list. */
export const LOCAL_HISTORY = 'history:local';
export const listKey = (user: string, home: string) => `list:${user}:${home}`;

export const LOCAL_SETTINGS = 'settings:local';
export const settingsKey = (user: string, home: string) => `settings:${user}:${home}`;
export const historyKey = (user: string, home: string) => `history:${user}:${home}`;

export const LOCAL_TRIPS = 'trips:local';
export const tripsKey = (user: string, home: string) => `trips:${user}:${home}`;
/** The branches to choose from, for when there is no reception inside the shop. */
export const BRANCHES = 'branches';
