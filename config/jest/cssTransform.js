//
//  cssTransform.js
//  tower-staff
//
//  Created by Jean-Pierre Höhmann on 2024-05-26.
//  Copyright © 2024-2026 valo.media GmbH. All rights reserved.
//

/**
 * This is a custom Jest transformer turning style imports into empty objects.
 *
 * See also: http://facebook.github.io/jest/docs/en/webpack.html
 *
 * @type {{getCacheKey(): string, process(): {code: string}}}
 */
module.exports = {
    process() {
        return {code: 'module.exports = {};'};
    },
    getCacheKey() {
        // The output is always the same.
        return 'cssTransform';
    },
};
