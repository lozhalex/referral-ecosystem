import webpushDefault from 'web-push';
import * as webpushNs from 'web-push';
console.log('default typeof:', typeof webpushDefault, '| setVapidDetails:', typeof webpushDefault?.setVapidDetails);
console.log('namespace keys:', Object.keys(webpushNs), '| ns.setVapidDetails:', typeof webpushNs.setVapidDetails, '| ns.default?.setVapidDetails:', typeof webpushNs.default?.setVapidDetails);